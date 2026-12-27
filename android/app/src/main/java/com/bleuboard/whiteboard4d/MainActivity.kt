package com.bleuboard.whiteboard4d

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private val TAG = "BleuBoard4D"

    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null
    private var pendingSave: ByteArray? = null
    private var pendingMediaRequest: PermissionRequest? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        // The page must always get an answer, or its file button stops responding.
        pendingFileChooser?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        pendingFileChooser = null
    }

    private val saveFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val bytes = pendingSave
        val uri = result.data?.data
        pendingSave = null
        if (bytes != null && uri != null) writeFile(uri, bytes)
    }

    private val askMediaPermission =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            pendingMediaRequest?.let { answerMediaRequest(it) }
            pendingMediaRequest = null
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // 1. Edge-to-Edge immersive fullscreen
        setupImmersiveWindow()

        // 2. Maximize display refresh rate (e.g. 90Hz/120Hz on supported screens)
        enableHighRefreshRate()

        // 3. Configure AndroidX WebViewAssetLoader
        assetLoader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        // 4. Initialize WebView (relies on window-level hardware acceleration)
        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#00000D"))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
        }
        setContentView(webView)
        layoutInflater.inflate(R.layout.loading, findViewById<ViewGroup>(android.R.id.content))

        configureWebSettings(webView.settings)

        // 5. Native JavaScript Interface Bridge
        webView.addJavascriptInterface(BleuBoardWebAppInterface(this), "AndroidBridge")

        // 6. Clients setup
        setupWebClients()

        // 7. Modern Hardware Back Button Handler
        setupBackNavigation()

        // 8. Load local bundled 4D spatial canvas
        val startUrl = "https://appassets.androidplatform.net/assets/www/index.html"
        Log.i(TAG, "Booting BleuBoard 4D Spatial Canvas from: $startUrl")
        webView.loadUrl(startUrl)
    }

    /** Uncovers the board. Call on the main thread. */
    fun hideLoading() {
        findViewById<View>(R.id.loading)?.let { (it.parent as ViewGroup).removeView(it) }
    }

    private fun setupImmersiveWindow() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }

        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())

        // Keep screen on during 3D spatial authoring sessions
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun enableHighRefreshRate() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                val modes = display?.supportedModes
                val maxRateMode = modes?.maxByOrNull { it.refreshRate }
                if (maxRateMode != null && maxRateMode.refreshRate > 60f) {
                    val params = window.attributes
                    params.preferredDisplayModeId = maxRateMode.modeId
                    window.attributes = params
                    Log.i(TAG, "Selected High Refresh Display Mode: ${maxRateMode.refreshRate} Hz")
                }
            } catch (e: Exception) {
                Log.w(TAG, "High refresh rate mode negotiation skipped", e)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebSettings(settings: WebSettings) {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false // Secure: file access disabled in favor of WebViewAssetLoader
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT

            // WebGL & Mixed Content settings
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString BleuBoard4D/1.0.0 (Android Native Shell)"
        }
    }

    private fun setupWebClients() {
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                // Allow navigation within our secure virtual asset host
                if (uri.host == "appassets.androidplatform.net") {
                    return false
                }
                // Open external links safely in external browser
                try {
                    val intent = Intent(Intent.ACTION_VIEW, uri)
                    view.context.startActivity(intent)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to launch external browser for $uri", e)
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                Log.i(TAG, "Canvas Page finished loading: $url")
                // The page says when it is ready. If it never does, don't keep the board covered.
                webView.postDelayed({ hideLoading() }, 5000)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                if (consoleMessage == null) return false
                val msg = "[BleuBoardJS] ${consoleMessage.message()} (at ${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
                when (consoleMessage.messageLevel()) {
                    ConsoleMessage.MessageLevel.ERROR -> Log.e(TAG, msg)
                    ConsoleMessage.MessageLevel.WARNING -> Log.w(TAG, msg)
                    else -> Log.d(TAG, msg)
                }
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.let { req ->
                    val origin = req.origin.toString()
                    // Verify request originates strictly from our trusted local asset domain
                    if (!origin.startsWith("https://appassets.androidplatform.net")) {
                        Log.w(TAG, "Rejected media permission request from untrusted origin: $origin")
                        req.deny()
                        return
                    }

                    // Ask Android only now, when the user has started a feature that needs it
                    val missing = req.resources.mapNotNull { mediaPermissions[it] }.filterNot { hasPermission(it) }
                    if (missing.isEmpty()) {
                        answerMediaRequest(req)
                    } else {
                        pendingMediaRequest?.deny()
                        pendingMediaRequest = req
                        askMediaPermission.launch(missing.toTypedArray())
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                if (pendingMediaRequest == request) pendingMediaRequest = null
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                pendingFileChooser?.onReceiveValue(null)
                pendingFileChooser = callback
                // Accept lists such as ".glb,.gltf" have no Android type, so show all files for those
                val type = params.acceptTypes.singleOrNull()?.takeIf { it.contains('/') } ?: "*/*"
                pickFile.launch(type)
                return true
            }
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Query JavaScript if in an edit mode or has active 3D selection to dismiss first
                webView.evaluateJavascript(
                    "typeof window.onAndroidBack === 'function' ? window.onAndroidBack() : false"
                ) { result ->
                    val handledInJs = result == "true"
                    if (!handledInJs) {
                        showExitDialog()
                    }
                }
            }
        })
    }

    private fun showExitDialog() {
        AlertDialog.Builder(this)
            .setTitle(R.string.exit_confirm_title)
            .setMessage(R.string.exit_confirm_message)
            .setPositiveButton(R.string.yes) { _, _ -> finish() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private val mediaPermissions = mapOf(
        PermissionRequest.RESOURCE_VIDEO_CAPTURE to Manifest.permission.CAMERA,
        PermissionRequest.RESOURCE_AUDIO_CAPTURE to Manifest.permission.RECORD_AUDIO
    )

    private fun hasPermission(name: String) =
        ContextCompat.checkSelfPermission(this, name) == PackageManager.PERMISSION_GRANTED

    private fun answerMediaRequest(request: PermissionRequest) {
        val granted = request.resources.filter { r -> mediaPermissions[r]?.let { hasPermission(it) } == true }
        if (granted.isNotEmpty()) request.grant(granted.toTypedArray()) else request.deny()
    }

    /** Opens Android's "Save as" screen for a file made by the web app. Call on the main thread. */
    fun askWhereToSave(name: String, mimeType: String, bytes: ByteArray) {
        pendingSave = bytes
        saveFile.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mimeType
            putExtra(Intent.EXTRA_TITLE, name)
        })
    }

    private fun writeFile(uri: Uri, bytes: ByteArray) {
        val message = try {
            contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
            R.string.file_saved
        } catch (e: Exception) {
            Log.e(TAG, "Could not write $uri", e)
            R.string.file_save_failed
        }
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        setupImmersiveWindow()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onDestroy() {
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.stopLoading()
        webView.clearHistory()
        webView.removeAllViews()
        webView.destroy()
        super.onDestroy()
    }
}
