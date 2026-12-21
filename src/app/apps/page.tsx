import { apps } from "@content/apps";
import { pageMetadata } from "@/seo/metadata";
import { Closing } from "@/ui/Closing";
import { PageHead } from "@/ui/PageHead";
import { sheetLabel } from "@/ui/sections";

export const metadata = pageMetadata({
  title: "Apps",
  description: "Games and simulators by Jorge Romero that run in the browser, each from one link.",
  path: "/apps",
});

// The catalog of the apps deployed under /apps (content/apps.ts). Each is a
// static build of its own, outside the site's pages, so a row is a plain link.
export default function AppsIndex() {
  return (
    <>
      <PageHead
        label={sheetLabel("/apps")}
        status={apps.length === 1 ? "1 app" : `${apps.length} apps`}
        title="Apps"
        lead="Games and simulators that run in the browser. Each opens from one link."
      />

      <section className="sec bare" aria-label="Apps">
        <div className="work-cols cols label" aria-hidden="true">
          <span>No.</span>
          <span>App</span>
          <span>Kind</span>
          <span>Status</span>
          <span>What it is</span>
        </div>
        <ol className="rows work">
          {apps.map((app, i) => (
            <li key={app.slug}>
              <a href={`/apps/${app.slug}`}>
                <span className="n">{String(i + 1).padStart(2, "0")}</span>
                <span className="t">{app.title}</span>
                <span className="r">{app.kind}</span>
                <span className="p">{app.status}</span>
                <span className="d">{app.description}</span>
                <span className="s mono">{app.stack.join(" · ")}</span>
              </a>
            </li>
          ))}
        </ol>
      </section>

      <div className="article-end">
        <Closing label="Who built these" />
      </div>
    </>
  );
}
