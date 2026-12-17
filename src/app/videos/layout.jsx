const VIDEOS_DESCRIPTION =
  "bouldering and rock climbing video edits from ppl climbing.";

export const metadata = {
  title: "videos — climbing edits",
  description: VIDEOS_DESCRIPTION,
  alternates: {
    canonical: "/videos",
  },
  openGraph: {
    type: "website",
    url: "/videos",
    title: "videos — ppl climbing",
    description: VIDEOS_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "videos — ppl climbing",
    description: VIDEOS_DESCRIPTION,
  },
};

export default function VideosLayout({ children }) {
  return children;
}
