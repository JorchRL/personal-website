# Measurement

`src/ui/TrackContacts.tsx` listens for clicks on links and sends the contact events
through `@vercel/analytics` `track` (no cookies): `contact_email` (a mailto to the
site's email), `cv_open` (/cv), `cv_download` (a PDF under /cv), `outbound_linkedin`,
`outbound_github` (his profiles), and whatever a link names in `data-track`
(`post_head_hire`, the status line above a post). Links stay plain links; with JavaScript off they work
and nothing is sent. Links to `/cv` use `prefetch={false}`.
