package com.rpm.prototype;

import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;
import org.json.JSONObject;

/**
 * The phone's Gemini Live connection, held in Java (the Ramblr pattern). The page asks to open one with a setup; Java
 * checks it with {@link VoiceToken#check}, opens the socket with the key in the {@code x-goog-api-key} header and sends
 * the checked setup itself. After that the page may send only {@code realtimeInput} and {@code toolResponse} messages.
 * The key never reaches the page, and neither the key nor any message is logged.
 */
final class NativeLive {
    interface Sink{void open(String id);void message(String id,String text);void closed(String id,String reason);}
    static final String ENDPOINT="https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
    static final int MAX_SEND_CHARS=1024*1024,MAX_INBOUND_CHARS=4*1024*1024;
    static final String KEY_REFUSED="Gemini refused the key. Check it in Settings.",OFFLINE="Voice needs the internet. Check the connection.",
        CLOSED="The voice connection closed.",KEY_UNREADABLE="The Gemini key could not be read. Connect it again in Settings.",
        STARTING="Voice is starting. Try again in a few seconds.";
    private static final Set<String> SENDABLE=Set.of("realtimeInput","toolResponse");
    private final Map<String,WebSocket> sockets=new ConcurrentHashMap<>();
    /** Sessions the page closed before Java opened them: the bridge closes at once, but opens queue on the voice thread. */
    private final Set<String> cancelled=ConcurrentHashMap.newKeySet();
    private boolean shut;
    private final Sink sink;private final String endpoint;
    NativeLive(Sink sink){this(sink,ENDPOINT);}
    NativeLive(Sink sink,String endpoint){this.sink=sink;this.endpoint=endpoint;}

    /** Opens session {@code id}: {} once the socket is asked for, {missingKey:true} with no key. Throws a plain sentence. */
    JSONObject open(String id,Object rawSetup,Callable<String> keys,long now)throws Exception{
        if(id==null||!id.matches("[a-f0-9-]{36}"))throw new IllegalArgumentException("Voice could not start.");
        synchronized(this){if(shut)throw new IllegalStateException(CLOSED);if(cancelled.remove(id))return new JSONObject();}
        JSONObject setup=VoiceToken.check(rawSetup);
        String key;
        try{key=keys.call();}catch(Exception e){throw new IllegalStateException(KEY_UNREADABLE);}
        if(key==null||key.isEmpty())return new JSONObject().put("missingKey",true);
        if(!VoiceToken.claim(now))throw new IllegalStateException(STARTING);
        String first=new JSONObject().put("setup",setup).toString();
        Request request=new Request.Builder().url(endpoint).header("x-goog-api-key",key).build();
        synchronized(this){
            if(shut)throw new IllegalStateException(CLOSED);
            if(cancelled.remove(id))return new JSONObject();
            sockets.put(id,LiveHttp.socket(request,new Listener(id,first)));
        }
        return new JSONObject();
    }

    /** Sends one page message on session {@code id}; anything but realtimeInput or toolResponse is refused. */
    boolean send(String id,String text){
        WebSocket socket=id==null?null:sockets.get(id);
        if(socket==null||text==null||text.length()>MAX_SEND_CHARS||!sendable(text))return false;
        return socket.send(text);
    }
    static boolean sendable(String text){
        try{JSONObject m=new JSONObject(text);if(m.length()==0)return false;for(Iterator<String> k=m.keys();k.hasNext();)if(!SENDABLE.contains(k.next()))return false;return true;}
        catch(Exception e){return false;}
    }
    void close(String id){
        if(id==null)return;
        WebSocket socket;
        synchronized(this){socket=sockets.remove(id);if(socket==null&&cancelled.size()<64)cancelled.add(id);}
        if(socket!=null)socket.close(1000,null);
    }
    /** Closes every session, for a page reload; new ones may open after. */
    void closeAll(){for(String id:sockets.keySet())close(id);}
    /** Closes every session and refuses new ones, for the activity's end. */
    void shutdown(){synchronized(this){shut=true;}closeAll();}
    boolean isOpen(String id){return sockets.containsKey(id);}

    static String reason(Throwable error,Response response){
        if(response!=null){int code=response.code();return code==400||code==401||code==403?KEY_REFUSED:CLOSED;}
        return error instanceof java.io.IOException?OFFLINE:CLOSED;
    }

    private final class Listener extends WebSocketListener {
        private final String id,first;private boolean done;
        Listener(String id,String first){this.id=id;this.first=first;}
        private boolean finish(){synchronized(NativeLive.this){if(done)return false;done=true;sockets.remove(id);return true;}}
        @Override public void onOpen(WebSocket socket,Response response){socket.send(first);sink.open(id);}
        @Override public void onMessage(WebSocket socket,String text){if(text.length()<=MAX_INBOUND_CHARS)sink.message(id,text);}
        @Override public void onMessage(WebSocket socket,ByteString bytes){if(bytes.size()<=MAX_INBOUND_CHARS)sink.message(id,bytes.utf8());}
        @Override public void onClosing(WebSocket socket,int code,String why){socket.close(1000,null);if(finish())sink.closed(id,code==1008?KEY_REFUSED:CLOSED);}
        @Override public void onClosed(WebSocket socket,int code,String why){if(finish())sink.closed(id,CLOSED);}
        @Override public void onFailure(WebSocket socket,Throwable error,Response response){if(finish())sink.closed(id,reason(error,response));}
    }
}
