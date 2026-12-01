package com.rpm.prototype;

import java.io.IOException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import okhttp3.*;

final class ModelHttpClient {
    private static final OkHttpClient CLIENT=new OkHttpClient.Builder().fastFallback(true).connectTimeout(8,TimeUnit.SECONDS).followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build();
    static Call call(Request request,int timeout){return CLIENT.newBuilder().retryOnConnectionFailure(request.method().equals("GET")||request.method().equals("HEAD")).readTimeout(timeout,TimeUnit.MILLISECONDS).build().newCall(request);}
    /** OkHttp upgrades a WebSocket only over HTTP/1.1, and a pooled connection is reused only for the same protocols. */
    private static final java.util.List<Protocol> HTTP1=java.util.List.of(Protocol.HTTP_1_1);
    /** A WebSocket on the shared pool, with pings so a quiet open line is not dropped by the network. */
    static WebSocket socket(Request request,WebSocketListener listener){return CLIENT.newBuilder().readTimeout(0,TimeUnit.MILLISECONDS).pingInterval(20,TimeUnit.SECONDS).build().newWebSocket(request,listener);}
    /** Opens TLS to a WebSocket host ahead of time on the same pool and protocol, so the socket's upgrade reuses it. */
    static CompletableFuture<Void> warmSocket(String endpoint){return warm(CLIENT.newBuilder().protocols(HTTP1).readTimeout(8000,TimeUnit.MILLISECONDS).build().newCall(new Request.Builder().url(endpoint).head().build()));}
    static CompletableFuture<Void> warm(String endpoint){return warm(call(new Request.Builder().url(endpoint).head().build(),8000));}
    private static CompletableFuture<Void> warm(Call call){
        CompletableFuture<Void> warmed=new CompletableFuture<>();
        call.enqueue(new Callback(){
            @Override public void onFailure(Call call,IOException error){warmed.completeExceptionally(error);}
            @Override public void onResponse(Call call,Response response){
                try(Response closed=response){if(closed.body()!=null)closed.body().string();warmed.complete(null);}
                catch(IOException error){warmed.completeExceptionally(error);}
            }
        });
        return warmed;
    }
}
