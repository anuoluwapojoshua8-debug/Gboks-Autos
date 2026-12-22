import { GalleryBody } from "@/components/gallery/GalleryBody";
import { listGallery } from "@/lib/gallery";
import { SITE } from "@/lib/constants";

export const metadata = {
  title: "Gallery",
  description: `${SITE.name} workshop in Lagos: bays, repairs and the team at work.`,
};

// Step 6: public Storage bucket when filled, curated seeds otherwise.
export default async function GalleryPage() {
  const { images, live } = await listGallery();
  return <GalleryBody images={images} live={live} />;
}
