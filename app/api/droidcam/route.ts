// Proxies a DroidCam Wi-Fi stream from a phone on the local network,
// so the browser can display it and take snapshots (same origin).
// Only private LAN addresses are allowed.

const PRIVATE_IP =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const host = (params.get("host") ?? "").trim();
  const port = Number(params.get("port") ?? "4747");
  const mode = params.get("mode") === "shot" ? "shot.jpg" : "video";

  if (!PRIVATE_IP.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return new Response("Enter your phone's local IP address (e.g. 192.168.1.5).", { status: 400 });
  }

  const controller = new AbortController();
  request.signal.addEventListener("abort", () => controller.abort());
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(`http://${host}:${port}/${mode}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);
    if (!upstream.ok || !upstream.body) {
      return new Response(
        upstream.status === 404
          ? "DroidCam answered but the stream path was not found."
          : "DroidCam is busy. Close other apps or tabs using it and try again.",
        { status: 502 },
      );
    }
    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "multipart/x-mixed-replace",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    clearTimeout(timeout);
    return new Response(
      "Could not reach DroidCam. Check the IP, that the app is open, and that your phone and computer are on the same Wi-Fi.",
      { status: 504 },
    );
  }
}
