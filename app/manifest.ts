import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "학습노트",
    short_name: "학습노트",
    description: "아이의 하루 공부를 기록하는 학습노트",
    start_url: "/",
    display: "standalone",
    background_color: "#f1f3ee",
    theme_color: "#f1f3ee",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
