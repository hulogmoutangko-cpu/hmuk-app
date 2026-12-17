import LoadingGif from "@/components/LoadingGif";

export default function Loading({ text = "Loading..." }: { text?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: 24, color: "var(--text-sub, #64748b)", fontSize: 13 }}>
      <LoadingGif />
      <span>{text}</span>
    </div>
  );
}
