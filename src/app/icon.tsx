import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#e6f0f5", color: "#087654", fontSize: 230, fontWeight: 800, letterSpacing: -24 }}>
      GC
    </div>,
    size,
  );
}
