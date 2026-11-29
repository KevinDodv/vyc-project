// Chỉ dev, chạy trong container frontend: nghe localhost:8000 rồi chuyển sang service `backend`.
// Lý do: proxy /api và /media trong frontend/astro.config.mjs trỏ http://localhost:8000, đúng khi
// chạy thẳng trên máy; trong container thì localhost là chính container frontend.
import net from "node:net";

const PORT = 8000;
const TARGET = process.env.API_FORWARD_HOST ?? "backend";

for (const host of ["127.0.0.1", "::1"]) {
  const server = net.createServer((client) => {
    const upstream = net.connect(PORT, TARGET);
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  // Container không bật IPv6 thì ::1 không nghe được: bỏ qua, 127.0.0.1 vẫn chạy.
  server.on("error", (error) => console.warn(`chuyen-tiep-api ${host}: ${error.message}`));
  server.listen(PORT, host);
}
