import Link from "next/link";
import NotFound from "@/app/not-found";
import { shownToys, getToy } from "@/toys/registry";
import { isReleased } from "@/toys/released";
import { ToyPost } from "@/toys/ToyPost";
import "@/toys/kit/plate.css";
import "@/toys/toys.css";
import { TOYS_PATH, toyPath } from "@/seo/urls";
import { PageHead } from "@/ui/PageHead"
import { pageMetadata } from "@/seo/metadata";
import { notFound } from "next/navigation";

type Params = { params: Promise<{ slug: string }> }

export const dynamicParams = false;

export function generateStaticParams() {
  return shownToys().map(({ toy }) => ({ slug: toy.manifest.slug }));
}


// func generateMetadata
export async function generateMetadata({ params }: Params) {
  const line = getToy((await params).slug);
  if (!line) return;
  const { slug, title, description } = line.toy.manifest;
  // An unreleased toy is shown only off production (pnpm dev, a preview): never indexed.
  return pageMetadata({title, description, path: toyPath(slug), noindex: !isReleased(slug)})
}

export default async function ToyPage({ params }: Params) {
  const line = getToy((await params).slug);
  if (!line) notFound();
  const { manifest, Face } = line.toy;
  return (
    <>
      <PageHead
        label={<Link href={TOYS_PATH}>Toys</Link>}
        status={isReleased(manifest.slug) ? undefined : <span className="toy-unreleased">Not released</span>}
        title={manifest.title}
        lead={manifest.description}
      />
      <div className="toy-figure">
        <Face no="Fig. 1" />
      </div>
      {line.post && <ToyPost slug={line.post} />}
    </>
  );
}
