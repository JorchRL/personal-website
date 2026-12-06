import Link from "next/link";
import { toysPage } from "@content/toys";
import { TodoText } from "@/content/TodoText";
import { pageMetadata } from "@/seo/metadata";
import { TOYS_PATH, toyPath } from "@/seo/urls";
import { shownToys } from "@/toys/registry";
import { isReleased } from "@/toys/released";
import { PageHead } from "@/ui/PageHead";
import { sheetLabel } from "@/ui/sections";
import "@/toys/toys.css";

// /toys: every toy this build shows, one row each, with a link to its page.
// Off production every toy is shown, and an unreleased one says so on its row.

export const metadata = pageMetadata({
  title: "Toys",
  description: "Small interactive programs by Jorge Romero, each on its own page.",
  path: TOYS_PATH,
});

export default function ToysIndex() {
  const toys = shownToys();
  return (
    <>
      <PageHead
        label={sheetLabel("/toys")}
        status={toys.length === 0 ? "None yet" : toys.length === 1 ? "1 toy" : `${toys.length} toys`}
        title="Toys"
        lead={<TodoText text={toysPage.lead} />}
      />
      <section className="sec bare" aria-label="Toys">
        {toys.length === 0 ? (
          <p className="toys-empty">{toysPage.empty}</p>
        ) : (
          <ol className="rows toys">
            {toys.map(({ toy: { manifest } }) => (
              <li key={manifest.slug}>
                <Link href={toyPath(manifest.slug)}>
                  <span className="t">{manifest.title}</span>
                  <span className="d">
                    {manifest.description}
                    {!isReleased(manifest.slug) && <span className="toy-unreleased">Not released</span>}
                  </span>
                  <span className="go">Open</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
