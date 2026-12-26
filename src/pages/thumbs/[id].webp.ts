import type { APIRoute } from "astro";
import sharp from "sharp";
import { getProducts } from "../../data/catalog";

export function getStaticPaths() {
  return getProducts().filter(p=>p.image).map(({ id, image }) => ({ params: { id }, props: { image } }));
}

export const GET: APIRoute = async ({ props }) => {
  const thumbnail = await sharp(`public/${props.image}`).resize(360).webp({ quality: 86 }).toBuffer();
  return new Response(new Uint8Array(thumbnail), { headers: { "Content-Type": "image/webp" } });
};
