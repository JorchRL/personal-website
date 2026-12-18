// An essay's own parts as plain markdown, for the post's twin (/blog/<slug>.md)
// and its word count. A scene and a check only act on the page, so they leave
// nothing; a decision keeps what was turned down. No React here.

export const essayPlain: Record<string, (props: Record<string, string>, children: string) => string> = {
  Scene: () => "",
  TwinCheck: () => "",
  Widget: ({ title }, children) => `Interactive figure, ${title}: ${children}`,
  LiveDemo: ({ title }, children) => `Interactive figure, ${title}: ${children}`,
  Decision: ({ turnedDown }, children) =>
    [`Decision: ${children}`, turnedDown && `Turned down: ${turnedDown}`].filter(Boolean).join("\n\n"),
};
