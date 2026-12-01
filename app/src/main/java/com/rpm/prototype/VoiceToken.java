package com.rpm.prototype;

import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The rules for the phone's Gemini Live setup. {@link NativeLive} runs {@link #check} on the setup the page asks for,
 * locks the model, and opens at most one session every {@link #GAP_MS}. The key never leaves Java.
 */
final class VoiceToken {
    static final String ORIGIN="https://generativelanguage.googleapis.com/";
    static final String MODEL="models/gemini-3.8-live";
    static final int MAX_SETUP_BYTES=64*1024;
    static final long GAP_MS=3000;
    private static final Set<String> FIELDS=Set.of("model","generationConfig","systemInstruction","tools","inputAudioTranscription","outputAudioTranscription","realtimeInputConfig");
    private static long last=Long.MIN_VALUE/2;
    private VoiceToken(){}

    /** The setup to bind, with the model set by Java, or an IllegalArgumentException with a plain sentence. */
    static JSONObject check(Object raw)throws Exception{
        if(!(raw instanceof JSONObject))throw new IllegalArgumentException("Voice setup is missing.");
        JSONObject setup=(JSONObject)raw;
        if(setup.toString().getBytes(StandardCharsets.UTF_8).length>MAX_SETUP_BYTES)throw new IllegalArgumentException("Voice setup is too large.");
        for(Iterator<String> keys=setup.keys();keys.hasNext();)if(!FIELDS.contains(keys.next()))throw new IllegalArgumentException("Voice setup has a field the phone does not allow.");
        if(setup.has("realtimeInputConfig")&&!detectionAllowed(setup.opt("realtimeInputConfig")))throw new IllegalArgumentException("Voice setup has a field the phone does not allow.");
        JSONObject config=setup.optJSONObject("generationConfig");
        JSONArray modalities=config==null?null:config.optJSONArray("responseModalities");
        if(modalities==null||modalities.length()!=1||!"AUDIO".equals(modalities.opt(0)))throw new IllegalArgumentException("Voice setup must answer in audio.");
        for(Iterator<String> keys=config.keys();keys.hasNext();){String key=keys.next();if(!"responseModalities".equals(key)&&!("speechConfig".equals(key)&&voiceAllowed(config.opt(key))))throw new IllegalArgumentException("Voice setup has a field the phone does not allow.");}
        JSONObject copy=new JSONObject(setup.toString());copy.put("model",MODEL);return copy;
    }

    /** One prebuilt Gemini voice by name; no cloned voice, language or other speech setting. */
    static boolean voiceAllowed(Object raw){
        if(!(raw instanceof JSONObject)||((JSONObject)raw).length()!=1)return false;
        JSONObject voice=((JSONObject)raw).optJSONObject("voiceConfig");
        if(voice==null||voice.length()!=1)return false;
        JSONObject prebuilt=voice.optJSONObject("prebuiltVoiceConfig");
        if(prebuilt==null||prebuilt.length()!=1)return false;
        Object name=prebuilt.opt("voiceName");
        return name instanceof String&&((String)name).matches("[A-Z][a-z]{1,23}");
    }

    /** Manual turns (the website's one ramble) or the phone's open line; nothing else. */
    static boolean detectionAllowed(Object raw){
        if(!(raw instanceof JSONObject))return false;
        JSONObject config=(JSONObject)raw;
        if(config.length()!=1||!(config.opt("automaticActivityDetection") instanceof JSONObject))return false;
        JSONObject d=config.optJSONObject("automaticActivityDetection");
        if(d.length()==1)return Boolean.TRUE.equals(d.opt("disabled"));
        Object silence=d.opt("silenceDurationMs");
        return d.length()==3&&Boolean.FALSE.equals(d.opt("disabled"))&&"END_SENSITIVITY_HIGH".equals(d.opt("endOfSpeechSensitivity"))
            &&(silence instanceof Integer||silence instanceof Long)&&((Number)silence).longValue()==500;
    }

    /** True and records the time when a session may open now; false within {@link #GAP_MS} of the last one. */
    static synchronized boolean claim(long now){if(now-last<GAP_MS)return false;last=now;return true;}
    static synchronized void resetForTest(){last=Long.MIN_VALUE/2;}

    /** Opens TLS to Gemini on a background thread. Sends no key and does not count as a session. */
    static void warm(){warm(ORIGIN);}
    static java.util.concurrent.CompletableFuture<Void> warm(String endpoint){return ModelHttpClient.warmSocket(endpoint);}

}
