package com.rpm.prototype;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import okhttp3.*;

/**
 * Voice's own OkHttp client, apart from Capture's {@link ModelHttpClient}. {@code fastFallback} races IPv6 and IPv4.
 * The warm-up and the Live socket share this pool over HTTP/1.1 (OkHttp upgrades a WebSocket only over HTTP/1.1, and
 * reuses a pooled connection only for the same protocols), so the socket's upgrade can reuse the warmed connection.
 */
final class LiveHttp {
    private static final OkHttpClient CLIENT=new OkHttpClient.Builder().fastFallback(true).protocols(List.of(Protocol.HTTP_1_1))
        .connectTimeout(8,TimeUnit.SECONDS).followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build();
    private LiveHttp(){}
    /** A WebSocket with pings, so a quiet open line is not dropped by the network. */
    static WebSocket socket(Request request,WebSocketListener listener){return CLIENT.newBuilder().readTimeout(0,TimeUnit.MILLISECONDS).pingInterval(20,TimeUnit.SECONDS).build().newWebSocket(request,listener);}
    /** Opens TLS to {@code endpoint} with a HEAD that carries no key. */
    static CompletableFuture<Void> warm(String endpoint){
        CompletableFuture<Void> warmed=new CompletableFuture<>();
        CLIENT.newBuilder().readTimeout(8000,TimeUnit.MILLISECONDS).build().newCall(new Request.Builder().url(endpoint).head().build()).enqueue(new Callback(){
            @Override public void onFailure(Call call,IOException error){warmed.completeExceptionally(error);}
            @Override public void onResponse(Call call,Response response){
                try(Response closed=response){closed.body().string();warmed.complete(null);}
                catch(IOException error){warmed.completeExceptionally(error);}
            }
        });
        return warmed;
    }
}
