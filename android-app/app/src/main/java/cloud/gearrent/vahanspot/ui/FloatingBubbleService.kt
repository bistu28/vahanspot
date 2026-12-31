package cloud.gearrent.vahanspot.ui

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import cloud.gearrent.vahanspot.R
import cloud.gearrent.vahanspot.service.LocationTrackingService
import java.util.Locale
import kotlin.math.hypot

/**
 * Native Android Floating Bubble Overlay Service.
 *
 * Displays a sticky hovering icon on the phone screen corner/edge showing
 * live GPS status and speedometer while the user moves between apps or uses the phone.
 * Allows one-tap return to VahanSpot or stopping location sharing directly.
 */
class FloatingBubbleService : Service() {

    private var windowManager: WindowManager? = null
    private var bubbleRoot: FrameLayout? = null
    private var pillContainer: LinearLayout? = null
    private var expandedCard: LinearLayout? = null
    private var textSpeed: TextView? = null
    private var textLive: TextView? = null
    private var cardSpeed: TextView? = null
    private var cardStatus: TextView? = null

    private lateinit var layoutParams: WindowManager.LayoutParams
    private var isExpanded = false
    private var currentSpeedKmh: Float = 0f
    private var currentIsLive: Boolean = true

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (!isEnabled(this) || !PermissionHelper.canDrawOverlays(this)) {
            Log.i(TAG, "Floating bubble is disabled or overlay permission is unavailable")
            stopSelf()
            return
        }

        try {
            setupBubbleView()
            running = true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to initialize floating bubble view", e)
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!isEnabled(this) || !PermissionHelper.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_UPDATE -> {
                val speed = intent.getFloatExtra(EXTRA_SPEED, currentSpeedKmh)
                val isLive = intent.getBooleanExtra(EXTRA_IS_LIVE, currentIsLive)
                updateTelemetryDisplay(speed, isLive)
            }
            ACTION_START -> {
                val speed = intent.getFloatExtra(EXTRA_SPEED, 0f)
                val isLive = intent.getBooleanExtra(EXTRA_IS_LIVE, true)
                updateTelemetryDisplay(speed, isLive)
            }
        }

        return START_NOT_STICKY
    }

    @SuppressLint("InflateParams", "ClickableViewAccessibility")
    private fun setupBubbleView() {
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val inflater = LayoutInflater.from(this)
        bubbleRoot = inflater.inflate(R.layout.layout_floating_bubble, null) as FrameLayout

        pillContainer = bubbleRoot?.findViewById(R.id.bubblePillContainer)
        expandedCard = bubbleRoot?.findViewById(R.id.bubbleExpandedCard)
        textSpeed = bubbleRoot?.findViewById(R.id.bubbleTextSpeed)
        textLive = bubbleRoot?.findViewById(R.id.bubbleTextLive)
        cardSpeed = bubbleRoot?.findViewById(R.id.cardTextSpeed)
        cardStatus = bubbleRoot?.findViewById(R.id.cardTextStatus)

        val btnOpenApp = bubbleRoot?.findViewById<View>(R.id.btnCardOpenApp)
        val btnStopSharing = bubbleRoot?.findViewById<View>(R.id.btnCardStopSharing)
        val btnClose = bubbleRoot?.findViewById<View>(R.id.btnCardClose)

        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val initialY = (resources.displayMetrics.heightPixels * 0.35f).toInt()

        layoutParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 16
            y = initialY
        }

        // Setup Dragging and Edge-Snapping
        setupTouchListener()

        // Card button actions
        btnOpenApp?.setOnClickListener {
            collapseCard()
            openMainActivity()
        }

        btnStopSharing?.setOnClickListener {
            collapseCard()
            LocationTrackingService.stopTracking(this)
            stopSelf()
        }

        btnClose?.setOnClickListener {
            collapseCard()
        }

        windowManager?.addView(bubbleRoot, layoutParams)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupTouchListener() {
        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var touchStartTime = 0L
        var isDragging = false
        val slop = 12 * resources.displayMetrics.density

        pillContainer?.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = layoutParams.x
                    initialY = layoutParams.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    touchStartTime = System.currentTimeMillis()
                    isDragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - initialTouchX
                    val dy = event.rawY - initialTouchY

                    if (!isDragging && hypot(dx.toDouble(), dy.toDouble()) > slop) {
                        isDragging = true
                    }

                    if (isDragging) {
                        layoutParams.x = initialX + dx.toInt()
                        layoutParams.y = initialY + dy.toInt()
                        safeUpdateViewLayout()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    val duration = System.currentTimeMillis() - touchStartTime
                    val totalDistance = hypot((event.rawX - initialTouchX).toDouble(), (event.rawY - initialTouchY).toDouble())

                    if (!isDragging && totalDistance < slop && duration < 300) {
                        // Single tap detected!
                        toggleCard()
                    } else if (isDragging) {
                        snapToNearestEdge()
                    }
                    isDragging = false
                    true
                }
                else -> false
            }
        }
    }

    private fun toggleCard() {
        if (isExpanded) {
            collapseCard()
        } else {
            expandCard()
        }
    }

    private fun expandCard() {
        isExpanded = true
        pillContainer?.visibility = View.GONE
        expandedCard?.visibility = View.VISIBLE
        safeUpdateViewLayout()
    }

    private fun collapseCard() {
        isExpanded = false
        expandedCard?.visibility = View.GONE
        pillContainer?.visibility = View.VISIBLE
        safeUpdateViewLayout()
        snapToNearestEdge()
    }

    private fun snapToNearestEdge() {
        val root = bubbleRoot ?: return
        val screenWidth = resources.displayMetrics.widthPixels
        val viewWidth = root.width.takeIf { it > 0 } ?: (80 * resources.displayMetrics.density).toInt()
        val centerX = layoutParams.x + viewWidth / 2

        val targetX = if (centerX < screenWidth / 2) {
            16
        } else {
            screenWidth - viewWidth - 16
        }

        val startX = layoutParams.x
        val animator = ValueAnimator.ofInt(startX, targetX).apply {
            duration = 220
            interpolator = DecelerateInterpolator()
            addUpdateListener {
                layoutParams.x = it.animatedValue as Int
                safeUpdateViewLayout()
            }
        }
        animator.start()
    }

    private fun openMainActivity() {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        startActivity(intent)
    }

    private fun updateTelemetryDisplay(speedKmh: Float, isLive: Boolean) {
        currentSpeedKmh = speedKmh
        currentIsLive = isLive

        val displaySpeed = if (speedKmh < 0.5f) 0 else speedKmh.toInt()
        textSpeed?.text = "$displaySpeed km/h"
        cardSpeed?.text = String.format(Locale.US, "%.1f km/h", if (speedKmh < 0.3f) 0f else speedKmh)

        if (isLive) {
            textLive?.text = "LIVE"
            textLive?.setTextColor(0xFF10B981.toInt())
            cardStatus?.text = "Broadcasting real-time GPS"
        } else {
            textLive?.text = "GPS"
            textLive?.setTextColor(0xFF0EA5E9.toInt())
            cardStatus?.text = "Connecting to network..."
        }
    }

    private fun safeUpdateViewLayout() {
        try {
            if (bubbleRoot != null && bubbleRoot?.isAttachedToWindow == true) {
                windowManager?.updateViewLayout(bubbleRoot, layoutParams)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Error updating floating bubble layout", e)
        }
    }

    override fun onDestroy() {
        running = false
        try {
            if (bubbleRoot != null && bubbleRoot?.isAttachedToWindow == true) {
                windowManager?.removeView(bubbleRoot)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Error removing floating bubble view", e)
        }
        bubbleRoot = null
        super.onDestroy()
    }

    companion object {
        private const val TAG = "FloatingBubbleService"
        const val ACTION_START = "cloud.gearrent.vahanspot.action.START_BUBBLE"
        const val ACTION_UPDATE = "cloud.gearrent.vahanspot.action.UPDATE_BUBBLE"
        const val ACTION_STOP = "cloud.gearrent.vahanspot.action.STOP_BUBBLE"
        const val EXTRA_SPEED = "extra_speed"
        const val EXTRA_IS_LIVE = "extra_is_live"
        private const val PREFS_NAME = "floating_bubble_preferences"
        private const val KEY_ENABLED = "bubble_enabled"

        @Volatile
        private var running = false

        fun isRunning(): Boolean = running

        fun isEnabled(context: Context): Boolean = context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_ENABLED, false)

        fun setEnabled(context: Context, enabled: Boolean) {
            context.applicationContext
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_ENABLED, enabled)
                .apply()
            if (!enabled) stop(context)
        }

        fun start(context: Context, speedKmh: Float = 0f, isLive: Boolean = true) {
            if (!isEnabled(context) || !PermissionHelper.canDrawOverlays(context)) return
            try {
                val intent = Intent(context, FloatingBubbleService::class.java).apply {
                    action = ACTION_START
                    putExtra(EXTRA_SPEED, speedKmh)
                    putExtra(EXTRA_IS_LIVE, isLive)
                }
                context.startService(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Could not start floating bubble service", e)
            }
        }

        fun updateTelemetry(context: Context, speedKmh: Float, isLive: Boolean) {
            if (!isRunning() || !isEnabled(context) || !PermissionHelper.canDrawOverlays(context)) return
            try {
                val intent = Intent(context, FloatingBubbleService::class.java).apply {
                    action = ACTION_UPDATE
                    putExtra(EXTRA_SPEED, speedKmh)
                    putExtra(EXTRA_IS_LIVE, isLive)
                }
                context.startService(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Could not update floating bubble telemetry", e)
            }
        }

        fun stop(context: Context) {
            try {
                val intent = Intent(context, FloatingBubbleService::class.java).apply {
                    action = ACTION_STOP
                }
                context.stopService(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Could not stop floating bubble service", e)
            }
        }
    }
}
