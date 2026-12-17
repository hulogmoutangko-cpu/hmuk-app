export const LOADING_GIF_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/loading.gif`;

// Shows the uploaded GIF, or public/loading.gif if none has been uploaded
export default function LoadingGif({ size = 64 }: { size?: number }) {
  const style = { width: size, height: size, objectFit: "contain" } as const;
  return (
    <object data={LOADING_GIF_URL} type="image/gif" aria-label="Loading" style={style}>
      <img src="/loading.gif" alt="" style={style} />
    </object>
  );
}
