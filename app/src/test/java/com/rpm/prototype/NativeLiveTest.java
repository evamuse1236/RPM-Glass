package com.rpm.prototype;

import static org.junit.Assert.*;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

public class NativeLiveTest {
    private static final String KEY="AIzaTEST0000000000000000000000000000000",ID="0b6c7a5e-6f39-4c1e-9d84-2b1a7c4e9f10";
    private static JSONObject setup()throws Exception{
        return new JSONObject().put("model","models/some-other-model").put("generationConfig",new JSONObject().put("responseModalities",new JSONArray().put("AUDIO")))
            .put("systemInstruction",new JSONObject()).put("tools",new JSONArray()).put("inputAudioTranscription",new JSONObject()).put("outputAudioTranscription",new JSONObject())
            .put("realtimeInputConfig",new JSONObject().put("automaticActivityDetection",new JSONObject().put("disabled",false).put("endOfSpeechSensitivity","END_SENSITIVITY_HIGH").put("silenceDurationMs",500)));
    }
    /** What the page would receive: open, each message, and the close sentence. */
    static final class Page implements NativeLive.Sink {
        final List<String> events=new CopyOnWriteArrayList<>();
        @Override public void open(String id){events.add("open");}
        @Override public void message(String id,String text){events.add("message:"+text);}
        @Override public void closed(String id,String reason){events.add("closed:"+reason);}
        void await(int n)throws Exception{for(int i=0;i<200&&events.size()<n;i++)Thread.sleep(10);assertTrue("events "+events,events.size()>=n);}
    }
    /** A Gemini stand-in: records what the phone sends and answers setup with setupComplete. */
    static final class Server extends WebSocketListener {
        final List<String> got=new CopyOnWriteArrayList<>();
        @Override public void onMessage(WebSocket socket,String text){got.add(text);if(text.startsWith("{\"setup\""))socket.send("{\"setupComplete\":{}}");}
        void await(int n)throws Exception{for(int i=0;i<200&&got.size()<n;i++)Thread.sleep(10);assertTrue("got "+got,got.size()>=n);}
    }
    @Before public void reset(){VoiceToken.resetForTest();}

    @Test public void javaOpensTheSocketWithTheKeyInAHeaderAndSendsTheCheckedSetupItself()throws Exception{
        try(MockWebServer gemini=new MockWebServer()){
            Server server=new Server();gemini.enqueue(new MockResponse().withWebSocketUpgrade(server));
            Page page=new Page();NativeLive live=new NativeLive(page,gemini.url("/ws").toString());
            assertEquals(0,live.open(ID,setup(),()->KEY,10_000).length());
            RecordedRequest upgrade=gemini.takeRequest(5,TimeUnit.SECONDS);
            assertEquals(KEY,upgrade.getHeader("x-goog-api-key"));
            assertFalse(upgrade.getPath().contains("key="));
            server.await(1);
            JSONObject first=new JSONObject(server.got.get(0)).getJSONObject("setup");
            assertEquals("the model is locked by Java","models/gemini-3.8-live",first.getString("model"));
            page.await(2);
            assertEquals("open",page.events.get(0));
            assertEquals("message:{\"setupComplete\":{}}",page.events.get(1));
            assertTrue(live.send(ID,"{\"realtimeInput\":{\"audio\":{\"data\":\"AAAA\",\"mimeType\":\"audio/pcm;rate=16000\"}}}"));
            assertTrue(live.send(ID,"{\"toolResponse\":{\"functionResponses\":[]}}"));
            assertFalse("the page cannot send a second setup",live.send(ID,"{\"setup\":{\"model\":\"models/other\"}}"));
            assertFalse(live.send(ID,"{\"realtimeInput\":{},\"setup\":{}}"));
            assertFalse(live.send(ID,"not json"));
            assertFalse(live.send("other-session","{\"realtimeInput\":{}}"));
            server.await(3);
            assertEquals(3,server.got.size());
            for(String event:page.events)assertFalse(event.contains(KEY));
            live.close(ID);
            assertFalse(live.isOpen(ID));
        }
    }

    @Test public void aBadSetupIsRefusedBeforeTheKeyIsReadAndNoKeyMeansMissingKey()throws Exception{
        boolean[] read={false};
        NativeLive live=new NativeLive(new Page(),"http://127.0.0.1:1/");
        try{live.open(ID,setup().put("speechConfig",new JSONObject()),()->{read[0]=true;return KEY;},0);fail();}
        catch(IllegalArgumentException e){assertEquals("Voice setup has a field the phone does not allow.",e.getMessage());}
        assertFalse(read[0]);
        assertTrue(live.open(ID,setup(),()->null,0).getBoolean("missingKey"));
        try{live.open(ID,setup(),()->{throw new javax.crypto.AEADBadTagException("Tag mismatch");},0);fail();}
        catch(IllegalStateException e){assertEquals(NativeLive.KEY_UNREADABLE,e.getMessage());}
        try{live.open("not an id",setup(),()->KEY,0);fail();}catch(IllegalArgumentException e){assertEquals("Voice could not start.",e.getMessage());}
    }

    @Test public void atMostOneSessionEveryThreeSeconds()throws Exception{
        try(MockWebServer gemini=new MockWebServer()){
            gemini.enqueue(new MockResponse().withWebSocketUpgrade(new Server()));gemini.enqueue(new MockResponse().withWebSocketUpgrade(new Server()));
            NativeLive live=new NativeLive(new Page(),gemini.url("/ws").toString());
            live.open(ID,setup(),()->KEY,10_000);
            try{live.open(ID,setup(),()->KEY,12_999);fail();}catch(IllegalStateException e){assertEquals(NativeLive.STARTING,e.getMessage());}
            live.open(ID,setup(),()->KEY,13_000);
            live.closeAll();
        }
    }

    @Test public void aRefusedKeyAndAnOfflinePhoneArePlainSentencesThatNeverEchoTheResponse()throws Exception{
        try(MockWebServer gemini=new MockWebServer()){
            gemini.enqueue(new MockResponse().setResponseCode(403).setBody("{\"error\":\"API key "+KEY+" not valid\"}"));
            Page page=new Page();NativeLive live=new NativeLive(page,gemini.url("/ws").toString());
            live.open(ID,setup(),()->KEY,10_000);
            page.await(1);
            assertEquals("closed:"+NativeLive.KEY_REFUSED,page.events.get(0));
        }
        Page offline=new Page();
        new NativeLive(offline,"http://127.0.0.1:1/ws").open(ID,setup(),()->KEY,20_000);
        offline.await(1);
        assertEquals("closed:"+NativeLive.OFFLINE,offline.events.get(0));
    }

    @Test public void warmSendsNoKeyOverHttp1SoTheSocketReusesItsConnection()throws Exception{
        try(MockWebServer gemini=new MockWebServer()){
            gemini.enqueue(new MockResponse());
            VoiceToken.warm(gemini.url("/").toString()).get(5,TimeUnit.SECONDS);
            RecordedRequest warmed=gemini.takeRequest();
            assertEquals("HEAD",warmed.getMethod());
            assertNull(warmed.getHeader("x-goog-api-key"));
            assertTrue("warming does not count as a session",VoiceToken.claim(1_000));
        }
    }

    @Test public void aCloseThatArrivesBeforeTheOpenMeansNoSocketAndShutdownRefusesNewOnes()throws Exception{
        try(MockWebServer gemini=new MockWebServer()){
            NativeLive live=new NativeLive(new Page(),gemini.url("/ws").toString());
            live.close(ID);
            assertEquals(0,live.open(ID,setup(),()->KEY,10_000).length());
            assertFalse(live.isOpen(ID));
            assertEquals("no socket was asked for",0,gemini.getRequestCount());
            assertTrue("the 3 s slot was not used up",VoiceToken.claim(10_001));
            VoiceToken.resetForTest();
            live.shutdown();
            try{live.open("1b6c7a5e-6f39-4c1e-9d84-2b1a7c4e9f10",setup(),()->KEY,20_000);fail();}catch(IllegalStateException e){assertEquals(NativeLive.CLOSED,e.getMessage());}
        }
    }

    @Test public void theProductionEndpointIsTheV1betaLiveSocket(){
        assertTrue(NativeLive.ENDPOINT.startsWith("https://generativelanguage.googleapis.com/ws/"));
        assertTrue(NativeLive.ENDPOINT.endsWith("v1beta.GenerativeService.BidiGenerateContent"));
    }
}
