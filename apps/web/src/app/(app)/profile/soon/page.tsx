import { ComingSoon } from "@/components/coming-soon";
import { ExportPreview, MedicationPreview } from "@/components/soon-previews";

export default function ProfileSoonPage() {
  return (
    <ComingSoon
      title="Profile"
      eyebrow="Coming to Profile"
      icon="profile"
      intro="What's planned for your profile and data."
      primary={{ href: "/profile", label: "Back to Profile" }}
      planned={[
        { title: "Medication", detail: "What you take and when.", when: "next", preview: <MedicationPreview /> },
        { title: "Download all your data", detail: "Everything you've logged, any time.", when: "later", preview: <ExportPreview /> },
      ]}
    />
  );
}
