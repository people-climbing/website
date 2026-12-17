const VIDEOS_DESCRIPTION =
  "bouldering and rock climbing video edits from ppl climbing.";

export const metadata = {
  title: "videos",
  description: VIDEOS_DESCRIPTION,
  alternates: {
    canonical: "/videos",
  },
  openGraph: {
    type: "website",
    url: "/videos",
    title: "ppl - videos",
    description: VIDEOS_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "ppl - videos",
    description: VIDEOS_DESCRIPTION,
  },
};

export default function VideosLayout({ children }) {
  return children;
}
