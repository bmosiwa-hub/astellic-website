// Cover colours by document type, so designed covers are easy to tell apart (as in HP-Hub).
const TONES = ["bg-brand-navy", "bg-[#1f5f6b]", "bg-[#3d5a3a]", "bg-[#5b3f6b]", "bg-[#7a4a2a]", "bg-[#2f4a7a]"];
function toneFor(key: string) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

/** The document's first page or preview image when there is one, else a designed cover. */
export default function PublicCover({ docRef, title, kind, hasImage }: { docRef: string; title: string; kind: string; hasImage: boolean }) {
  if (hasImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/fp_financing_hub/sources/${docRef}/thumbnail`} alt="" loading="lazy" className="w-full aspect-[3/4] object-cover object-top bg-white border border-gray-200" />
    );
  }
  return (
    <div className={`w-full aspect-[3/4] ${toneFor(kind)} p-4 flex flex-col justify-between text-white`}>
      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e8cf8f]">{kind}</span>
      <span className="font-serif text-sm font-semibold leading-snug line-clamp-6">{title}</span>
    </div>
  );
}
