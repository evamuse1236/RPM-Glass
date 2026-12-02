package com.rpm.prototype;

import android.app.*;
import android.animation.ValueAnimator;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;

/** A trusted, bundled conversation surface. All networking is native and HTTPS-only. */
public class CompanionActivity extends Activity {
    protected boolean planning(){return false;}
    private final CompanionVoice voice=new CompanionVoice(this,this::reply);
    private volatile boolean diagnosticReady=false;
    private WebView web;private boolean expanded=false,closing=false;
    private double captureHeightCss=300,captureWidthCss=0;
    private boolean captureMeasured=false,captureReduceMotion=false,finishingMotion=false;
    private CompanionSettingsController settingsController;
    private FrameLayout root;private int insetTop=0,insetBottom=0,insetLeft=0,insetRight=0,systemBottom=0;
    private final ExecutorService work=Executors.newFixedThreadPool(2);
    private final ExecutorService captureInput=Executors.newSingleThreadExecutor();
    // Voice gets its own thread so a cold start's load, save and model warm-up never queue the token mint.
    private final ExecutorService voiceWork=Executors.newSingleThreadExecutor();
    // The Gemini Live socket lives here, not in the page: the key stays in Java. Events reach the page as window.rpmLive(id,kind,text).
    private final NativeLive live=new NativeLive(new NativeLive.Sink(){
        @Override public void open(String id){toLive(id,"open",null);}
        @Override public void message(String id,String text){toLive(id,"message",text);}
        @Override public void closed(String id,String reason){toLive(id,"close",reason);}
    });
    private void toLive(String id,String kind,String text){String js="window.rpmLive?.("+JSONObject.quote(id)+","+JSONObject.quote(kind)+","+(text==null?"null":JSONObject.quote(text))+")";runOnUiThread(()->{if(!closing&&web!=null)web.evaluateJavascript(js,null);});}
    private final Runnable syncRefresh=()->{if(!closing&&web!=null)web.evaluateJavascript("window.rpmPhoneRefresh?.()",null);};
    void syncChanged(){syncRefresh.run();}
    private final ModelRequests modelRequests=new ModelRequests();private final ModelGateway models=new ModelGateway(this);
    @Override public void onCreate(Bundle saved){super.onCreate(saved);expanded=saved!=null&&saved.getBoolean("expanded");getWindow().setBackgroundDrawableResource(android.R.color.transparent);getWindow().clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        if(!planning()){work.execute(models::warm);if(GeminiKey.has(this))voiceWork.execute(VoiceToken::warm);}
        if(planning()){expanded=true;getWindow().setBackgroundDrawableResource(R.color.rpm_surface);}
        web=new WebView(this);if(!planning())web.setAlpha(0);web.setBackgroundColor(planning()?getColor(R.color.rpm_surface):Color.TRANSPARENT);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setMediaPlaybackRequiresUserGesture(true);s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSafeBrowsingEnabled(true);applyTextScale();
        settingsController=new CompanionSettingsController(this,this::settingsChanged);
        web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage message){if(!diagnosticReady)Diagnostics.chrome(CompanionActivity.this,message);return false;}
            @Override public void onPermissionRequest(PermissionRequest request){voice.micRequest(request);}
            @Override public void onPermissionRequestCanceled(PermissionRequest request){voice.micCanceled(request);}});
        web.addJavascriptInterface(new Bridge(),"RpmNative");web.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                try{Diagnostics.recordNow(CompanionActivity.this,Diagnostics.event("crash","error","webview.renderer","error",new JSONObject().put("didCrash",detail.didCrash()).put("priority",detail.rendererPriorityAtExit())));}catch(Exception ignored){}
                return false;
            }
            @Override public void onPageFinished(WebView v,String url){if(BuildConfig.DEBUG)VoiceHarness.arm(v,CompanionActivity.this);if("https://rpm.local/index.html".equals(url)){arrive();}syncSurfaceInsets();}
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){return CompanionSurface.serve(CompanionActivity.this,r);}
        });
        // A full transparent host lets Android deliver reliable IME/system insets.
        // Only the small child panel is painted; it stays entirely above the keyboard.
        root=new FrameLayout(this);root.setBackgroundColor(planning()?getColor(R.color.rpm_surface):Color.TRANSPARENT);root.addView(web);root.setOnClickListener(v->finish());setContentView(root);
        getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.MATCH_PARENT);
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        if(planning())CompanionSurface.paintPlannerBars(this,root,web,CompanionSurface.systemNight(this));
        root.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime());insetTop=i.top;insetBottom=i.bottom;insetLeft=i.left;insetRight=i.right;systemBottom=insets.getInsets(WindowInsets.Type.systemBars()).bottom;web.evaluateJavascript("window.rpmCaptureKeyboard?.("+insets.isVisible(WindowInsets.Type.ime())+")",null);}else{insetTop=insets.getSystemWindowInsetTop();insetBottom=insets.getSystemWindowInsetBottom();insetLeft=insets.getSystemWindowInsetLeft();insetRight=insets.getSystemWindowInsetRight();}size();syncSurfaceInsets();return insets;});
        root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(r-l!=or-ol||b-t!=ob-ot)size();});size();if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);String target=getIntent().getStringExtra("plannerTarget");web.loadUrl(planning()?"https://rpm.local/planner.html"+(target!=null?"#open="+Uri.encode(target):"ideas".equals(getIntent().getStringExtra("plannerAction"))?"#ideas":""):"https://rpm.local/index.html");
    }
    // Keep the WebView stable. Animate the visible content within its viewport,
    // so resizing cannot discard the Android WebView compositor's current frame.
    private void syncSurfaceInsets(){if(Build.VERSION.SDK_INT>=30&&web!=null)web.evaluateJavascript("window.rpmSurfaceInsetsValue={bottom:"+Math.max(0,insetBottom-systemBottom)+",width:"+web.getWidth()+",animate:"+ValueAnimator.areAnimatorsEnabled()+"};window.rpmSurfaceInsets?.(window.rpmSurfaceInsetsValue)",null);}
    private void size(){
        if(root==null||web==null)return;
        android.util.DisplayMetrics m=getResources().getDisplayMetrics();
        int width=root.getWidth()>0?root.getWidth():m.widthPixels,height=root.getHeight()>0?root.getHeight():m.heightPixels;
        boolean wide=expanded||effectiveFontScale()>1.3f;int pad=dp(wide?4:12);
        int layoutBottom=Build.VERSION.SDK_INT>=30?systemBottom:insetBottom;
        int availableWidth=Math.max(1,width-insetLeft-insetRight-pad*2),availableHeight=Math.max(1,height-insetTop-layoutBottom-pad-dp(planning()?4:24));
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(wide?availableWidth:Math.min(dp(560),availableWidth),availableHeight,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
        p.setMargins(insetLeft+pad,insetTop+dp(planning()?4:24),insetRight+pad,layoutBottom+pad);
        FrameLayout.LayoutParams old=(FrameLayout.LayoutParams)web.getLayoutParams();
        if(old!=null&&old.width==p.width&&old.height==p.height&&old.gravity==p.gravity&&old.leftMargin==p.leftMargin&&old.rightMargin==p.rightMargin&&old.topMargin==p.topMargin&&old.bottomMargin==p.bottomMargin)return;
        web.setLayoutParams(p);
    }
    private void openKeyboard(){if(web==null)return;web.post(()->{if(closing||web==null)return;web.requestFocus();web.evaluateJavascript("document.getElementById('message')?.focus({preventScroll:true})",r->{if(web!=null&&!closing)((android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).showSoftInput(web,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);});});}
    private float effectiveFontScale(){return getResources().getConfiguration().fontScale*(planning()?1f:CompanionControls.widgetTextScale(this)/100f);}
    private void applyTextScale(){if(web!=null)web.getSettings().setTextZoom(Math.round(effectiveFontScale()*100));}
    private JSONObject phoneStatus()throws JSONException{return CompanionAlerts.status(this,!planning()).put("reducedMotion",!ValueAnimator.areAnimatorsEnabled()).put("debug",(getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0).put("hasGeminiKey",GeminiKey.has(this));}
    private void settingsChanged(){if(closing||web==null)return;applyTextScale();size();web.evaluateJavascript("window.rpmPhoneRefresh?.()",null);web.evaluateJavascript("window.dispatchEvent(new Event('rpm-settings-refresh'))",null);}
    private void openIntegratedSettings(String section){if(web==null)return;if(section==null||section.isBlank())section="settings";String destination=section;if(planning())web.evaluateJavascript("window.rpmOpenSettings?.("+JSONObject.quote(destination)+")",null);else{JSONObject target=new JSONObject();try{target.put("view",destination);}catch(JSONException ignored){}startActivity(new Intent(this,PlannerActivity.class).putExtra("plannerTarget",target.toString()));}}
    @Override public void finish(){
        if(finishingMotion)return;
        if(!planning()&&web!=null&&captureMeasured&&!closing&&!captureReduceMotion&&ValueAnimator.areAnimatorsEnabled()){
            finishingMotion=true;web.animate().alpha(0).translationY(dp(12)).setDuration(160).withEndAction(()->super.finish()).start();
        }else super.finish();
    }
    private void handleBack(){if(web==null){finish();return;}web.evaluateJavascript("window.rpmHandleBack?.() ?? false",handled->{if(!"true".equals(handled))finish();});}
    @android.annotation.SuppressLint("GestureBackNavigation") // API 26–32 fallback only; API 33+ registers OnBackInvokedCallback above.
    @Override public void onBackPressed(){if(Build.VERSION.SDK_INT<33)handleBack();}
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    @Override protected void onSaveInstanceState(Bundle out){out.putBoolean("expanded",expanded);super.onSaveInstanceState(out);}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);if(intent.getBooleanExtra("reload",false)){live.closeAll();web.reload();}else if(!planning())arrive();}
    // The widget's mic opens Capture already listening (once: a reload afterwards only focuses the field); anything else opens the keyboard.
    // Capture tells the page how it was opened: the widget's Capture bar is for typing, so it never pre-opens a Live session.
    /** Opened from the launcher or planner with a Gemini key, Capture listens at once, so no keyboard. */
    static boolean opensListening(String kind,boolean hasKey){return "open".equals(kind)&&hasKey;}
    static String arrival(String action){return "com.rpm.widget.capture".equals(action)?"type":"open";}
    private void arrive(){if(web==null)return;if(!"com.rpm.widget.voice".equals(getIntent().getAction())){String kind=arrival(getIntent().getAction());web.post(()->{if(!closing&&web!=null)web.evaluateJavascript("window.rpmCaptureArrived?window.rpmCaptureArrived("+JSONObject.quote(kind)+"):(window.rpmPendingArrival="+JSONObject.quote(kind)+")",null);});if(!opensListening(kind,GeminiKey.has(this)))openKeyboard();return;}getIntent().setAction("com.rpm.widget.capture");if(BuildConfig.DEBUG&&VoiceHarness.holding(this))return;web.post(()->{if(!closing&&web!=null)web.evaluateJavascript("window.rpmStartVoice?window.rpmStartVoice():(window.rpmPendingVoice=true)",null);});}
    private android.content.BroadcastReceiver notchSaved;
    @Override protected void onResume(){super.onResume();notchSaved=NotchRunner.onSaved(this,()->{if(!closing&&web!=null)web.evaluateJavascript("window.rpmPhoneRefresh?.()",null);});applyTextScale();if(settingsController!=null)settingsController.onResume();work.execute(()->{NotchSetup.check(this);try{JSONObject d=CompanionStore.read(this);if(d!=null)CompanionAlerts.reconcile(this,d,false);}catch(Exception ignored){}runOnUiThread(this::settingsChanged);});}
    @Override protected void onPause(){if(web!=null&&!voice.asking())web.evaluateJavascript("window.rpmVoiceBackground?.()",null);unregisterReceiver(notchSaved);if(settingsController!=null)settingsController.onPause();super.onPause();}
    @Override public void onConfigurationChanged(android.content.res.Configuration c){super.onConfigurationChanged(c);size();applyTextScale();settingsChanged();}
    @Override protected void onActivityResult(int request,int result,Intent intent){super.onActivityResult(request,result,intent);if(voice.dictated(request,result,intent))return;if(settingsController!=null)settingsController.onActivityResult(request,result,intent);}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);
        if(voice.permissionResult(request,results))return;
        if(settingsController!=null)settingsController.onRequestPermissionsResult(request);settingsChanged();}
    @Override protected void onDestroy(){closing=true;modelRequests.cancelAll();if(settingsController!=null){settingsController.destroy();settingsController=null;}if(web!=null){web.removeJavascriptInterface("RpmNative");web.destroy();web=null;}live.shutdown();captureInput.shutdown();voiceWork.shutdown();work.shutdown();super.onDestroy();}
    private void reply(String id,Object value,String error){runOnUiThread(()->{if(!closing&&web!=null)web.evaluateJavascript("window.rpmBridgeResult("+JSONObject.quote(id)+","+(value==null?"null":value.toString())+","+(error==null?"null":JSONObject.quote(error))+")",null);});}
    final class Bridge {
        @JavascriptInterface public void diagnostic(String body){if(!closing)Diagnostics.fromJs(CompanionActivity.this,body);}
        @JavascriptInterface public void diagnosticsReady(){diagnosticReady=true;}
        /** One page message on an open Live session; NativeLive refuses anything but realtimeInput and toolResponse. */
        @JavascriptInterface public boolean liveSend(String session,String text){return !closing&&live.send(session,text);}
        @JavascriptInterface public void liveClose(String session){live.close(session);}
        @JavascriptInterface public void invoke(String id,String action,String payload){if(closing||id==null||!id.matches("[a-f0-9-]{36}:[0-9]{1,12}")||payload==null||payload.length()>16*1024*1024)return;
            final JSONObject p;final String modelId;final ModelRequests.Request request;
            try{p=new JSONObject(payload);
                // Ordered, durable writes for unsent text. Never put this payload in diagnostics.
                if("captureDraft".equals(action)&&!planning()){
                    final String text=p.has("text")?p.getString("text"):null;
                    if(text!=null&&text.length()>12000)throw new IllegalArgumentException("Capture text is too long");
                    captureInput.execute(()->{try{
                        android.content.SharedPreferences prefs=getSharedPreferences("capture-input",MODE_PRIVATE);
                        if(text!=null&&!prefs.edit().putString("text",text).commit())throw new IOException("Draft could not be kept");
                        reply(id,new JSONObject().put("present",prefs.contains("text")).put("text",prefs.getString("text","")),null);
                    }catch(Exception e){reply(id,null,"Could not keep this draft on the phone.");}});return;
                }
                if("captureSize".equals(action)&&!planning()){
                    final double h=p.optDouble("height"),w=p.optDouble("width");
                    if(!Double.isFinite(h)||!Double.isFinite(w)||h<1||h>100000||w<100||w>4000)throw new IllegalArgumentException("Invalid Capture size");
                    runOnUiThread(()->{if(closing||web==null)return;boolean animate=captureMeasured;captureMeasured=true;captureHeightCss=h;captureWidthCss=w;captureReduceMotion=p.optBoolean("reducedMotion",false);size();if(!animate)web.animate().alpha(1).setDuration(captureReduceMotion||!ValueAnimator.areAnimatorsEnabled()?0:180).start();reply(id,new JSONObject(),null);});return;
                }
                if("cancelModel".equals(action)){reply(id,new JSONObject().put("cancelled",modelRequests.cancel(p.getString("requestId"))),null);return;}
                modelId=p.optString("requestId",id);
                request=("model".equals(action)||"decision".equals(action))?modelRequests.register(modelId):null;
            }catch(Exception e){reply(id,null,e.getMessage());return;}
            switch(action){
                case "liveOpen":case "micAccess":voiceWork.execute(()->{BridgeCallRecord log=new BridgeCallRecord(action,p);try{Object result="liveOpen".equals(action)?live.open(p.optString("id",null),p.opt("setup"),()->GeminiKey.get(CompanionActivity.this),System.currentTimeMillis()):voice.invoke(action,p);log.result(result);reply(id,result,null);}
                    catch(Exception e){reply(id,null,log.fail(e));}finally{log.record(CompanionActivity.this,id,modelId);}});return;
                default:break;
            }
            work.execute(()->{BridgeCallRecord log=new BridgeCallRecord(action,p);try{Object result;
                switch(action){
                    case "load":result=CompanionStore.loadReply(CompanionActivity.this,p,phoneStatus());break;
                    case "save":CompanionStore.write(CompanionActivity.this,p.getJSONObject("data"),p.getInt("expected"),p.optString("origin","local"));result=phoneStatus();break;
                    case "status":result=phoneStatus();break;
                    case "surface":if(!planning())throw new IllegalArgumentException("Unsupported phone action.");boolean dark=p.getBoolean("dark");runOnUiThread(()->{if(!closing&&web!=null)CompanionSurface.paintPlannerBars(CompanionActivity.this,root,web,dark);});result=new JSONObject();break;
                    case "legacyEntries":result=LegacyImport.read(CompanionActivity.this);break;
                    case "legacyImported":LegacyImport.markDone(CompanionActivity.this);result=new JSONObject();break;
                    case "dictate":runOnUiThread(()->voice.dictate(id));return;
                    case "micSettings":case "telegram":result=voice.invoke(action,p);break;
                    case "haptic":runOnUiThread(()->{if(!closing&&web!=null)web.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);});result=new JSONObject();break;
                    case "keyboard":runOnUiThread(()->{if(closing||web==null)return;web.requestFocus();((android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).showSoftInput(web,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);});result=new JSONObject();break;
                    case "appSettings":result=settingsController.read();break;
                    case "appControl":result=CompanionControls.apply(CompanionActivity.this,p);runOnUiThread(CompanionActivity.this::settingsChanged);break;
                    case "settingsAction":result=settingsController.apply(p);runOnUiThread(CompanionActivity.this::settingsChanged);break;
                    case "calendarList":result=PlannerCalendar.calendars(CompanionActivity.this);break;
                    case "calendarRead":result=PlannerCalendar.read(CompanionActivity.this,p.optLong("anchor",System.currentTimeMillis()));break;
                    case "calendarSelect":PlannerCalendar.select(CompanionActivity.this,p.getJSONArray("ids"));result=new JSONObject();break;
                    case "calendarPermission":runOnUiThread(()->requestPermissions(new String[]{android.Manifest.permission.READ_CALENDAR},301));result=new JSONObject();break;
                    case "model":result=models.model(p,request,ModelStream.sink(web,()->closing,id));break;
                    case "decision":result=models.decision(p.getJSONObject("body"),request);break;
                    case "arm":CompanionAlerts.arm(CompanionActivity.this,p.getLong("id"));result=new JSONObject();break;
                    case "settings":String settingsSection=p.optString("section","settings");runOnUiThread(()->openIntegratedSettings(settingsSection));result=new JSONObject();break;
                    case "planner":String plannerTarget=p.toString();runOnUiThread(()->startActivity(new Intent(CompanionActivity.this,PlannerActivity.class).putExtra("plannerTarget",plannerTarget)));result=new JSONObject();break;
                    case "capture":runOnUiThread(()->{startActivity(new Intent(CompanionActivity.this,CompanionActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));if(CompanionActivity.this instanceof PlannerActivity)finish();});result=new JSONObject();break;
                    case "minimize":runOnUiThread(()->finish());result=new JSONObject();break;
                    case "expand":runOnUiThread(()->{expanded=!expanded;size();});result=new JSONObject();break;
                    default:throw new IllegalArgumentException("Unsupported phone action.");
                }log.result(result);reply(id,result,null);
            }catch(Exception e){reply(id,null,log.fail(e));}finally{log.record(CompanionActivity.this,id,modelId);if(request!=null)modelRequests.finish(modelId,request);}});
        }
    }
}
