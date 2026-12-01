package com.rpm.prototype;

import static org.junit.Assert.*;

import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

public class VoiceTokenTest {
    private static final String KEY="AIzaTEST0000000000000000000000000000000";
    private static JSONObject setup()throws Exception{
        return new JSONObject().put("model","models/some-other-model").put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("AUDIO")))
            .put("systemInstruction",new JSONObject()).put("tools",new JSONArray()).put("inputAudioTranscription",new JSONObject()).put("outputAudioTranscription",new JSONObject()).put("realtimeInputConfig",detection(new JSONObject().put("disabled",true)));
    }
    private static JSONObject detection(JSONObject d)throws Exception{return new JSONObject().put("automaticActivityDetection",d);}
    private static JSONObject openLine()throws Exception{return new JSONObject().put("disabled",false).put("endOfSpeechSensitivity","END_SENSITIVITY_HIGH").put("silenceDurationMs",500);}
    private static String rejection(Object setup){try{VoiceToken.check(setup);return null;}catch(Exception e){return e.getMessage();}}
    @Before public void reset(){VoiceToken.resetForTest();}

    @Test public void setupChecksRefuseSizeFieldsAndModalities()throws Exception{
        assertEquals("Voice setup is missing.",rejection(null));
        assertEquals("Voice setup is missing.",rejection("text"));
        StringBuilder big=new StringBuilder();while(big.length()<=64*1024)big.append("words ");
        assertEquals("Voice setup is too large.",rejection(setup().put("systemInstruction",new JSONObject().put("text",big.toString()))));
        assertEquals("Voice setup has a field the phone does not allow.",rejection(setup().put("contextWindowCompression",new JSONObject())));
        assertEquals("Voice setup must answer in audio.",rejection(setup().put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("TEXT")))));
        assertEquals("Voice setup must answer in audio.",rejection(setup().put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("AUDIO").put("TEXT")))));
        assertEquals("Voice setup must answer in audio.",rejection(new JSONObject().put("tools",new JSONArray())));
        assertNull(rejection(setup()));
        assertNull(rejection(new JSONObject().put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("AUDIO")))));
    }

    private static JSONObject spoken(Object speech)throws Exception{return new JSONObject().put("responseModalities",new JSONArray().put("AUDIO")).put("speechConfig",speech);}
    private static JSONObject voice(Object name)throws Exception{return new JSONObject().put("voiceConfig",new JSONObject().put("prebuiltVoiceConfig",new JSONObject().put("voiceName",name)));}

    @Test public void aChosenVoiceAndAPersonaPromptPassAndNothingWiderDoes()throws Exception{
        String refused="Voice setup has a field the phone does not allow.";
        StringBuilder rules=new StringBuilder();while(rules.length()<40_000)rules.append("Rule line. ");
        StringBuilder persona=new StringBuilder();while(persona.length()<300)persona.append("a calm coach ");
        String prompt=rules+"\n\nPersona: speak as "+persona.substring(0,300)+"\nThe rules above always win over the persona.";
        JSONObject chosen=setup().put("generationConfig",spoken(voice("Kore"))).put("systemInstruction",new JSONObject().put("parts",new JSONArray().put(new JSONObject().put("text",prompt))));
        JSONObject bound=VoiceToken.check(chosen);
        assertEquals("Kore",bound.getJSONObject("generationConfig").getJSONObject("speechConfig").getJSONObject("voiceConfig").getJSONObject("prebuiltVoiceConfig").getString("voiceName"));
        assertEquals(prompt,bound.getJSONObject("systemInstruction").getJSONArray("parts").getJSONObject(0).getString("text"));
        assertEquals(VoiceToken.MODEL,bound.getString("model"));
        assertNull(rejection(setup().put("generationConfig",spoken(voice("Achernar")))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken(voice("kore")))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken(voice("Kore; drop")))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken(voice(42)))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken(voice("Kore").put("languageCode","en-US")))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken(new JSONObject().put("voiceConfig",new JSONObject().put("replicatedVoiceConfig",new JSONObject()))))));
        assertEquals(refused,rejection(setup().put("generationConfig",spoken("Kore"))));
        assertEquals(refused,rejection(setup().put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("AUDIO")).put("temperature",2))));
    }

    @Test public void detectionAllowsManualTurnsAndThePhonesOpenLineAndNothingWider()throws Exception{
        String refused="Voice setup has a field the phone does not allow.";
        assertNull(rejection(setup()));
        assertNull(rejection(setup().put("realtimeInputConfig",detection(openLine()))));
        assertNull(rejection(setup().put("realtimeInputConfig",new JSONObject(detection(openLine()).toString()))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",new JSONObject())));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(new JSONObject()))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(openLine()).put("activityHandling","NO_INTERRUPTION"))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(openLine().put("silenceDurationMs",100)))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(openLine().put("endOfSpeechSensitivity","END_SENSITIVITY_LOW")))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(openLine().put("prefixPaddingMs",20)))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(new JSONObject().put("disabled",false)))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig",detection(new JSONObject().put("disabled","true")))));
        assertEquals(refused,rejection(setup().put("realtimeInputConfig","auto")));
    }

    @Test public void redactionRemovesGeminiKeysAndTokens(){
        String text=DiagnosticRedaction.text("sent "+KEY+" got auth_tokens/abc-123_x",new String[0]);
        assertFalse(text.contains("AIza"));assertFalse(text.contains("abc-123_x"));assertTrue(text.contains("auth_tokens/[REDACTED]"));
    }

    private static final String NEW_KEY="AQ.Ab8TEST00000000000000000000000000000000000000000";
    @Test public void keysInGooglesNewerAqFormatAreAcceptedAndRedacted(){
        assertNull(GeminiKey.problem(KEY));
        assertNull(GeminiKey.problem(NEW_KEY));
        assertNotNull(GeminiKey.problem("AQ.short"));
        assertNotNull(GeminiKey.problem("sk-0000000000000000000000000000000000"));
        assertFalse(DiagnosticRedaction.text("sent "+NEW_KEY+" ok",new String[0]).contains("Ab8TEST"));
    }
}
