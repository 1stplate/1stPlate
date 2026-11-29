import { ComingSoon } from "@/components/coming-soon";
import { CoachPreview, FormFeedbackPreview, ImportPreview, TrendWeightPreview, WearablesPreview } from "@/components/soon-previews";

export default function FitnessSoonPage() {
  return (
    <ComingSoon
      title="Fitness"
      eyebrow="Coming to Fitness"
      icon="fitness"
      intro="What's planned next for training."
      primary={{ href: "/fitness/workout", label: "Back to Fitness" }}
      planned={[
        { title: "Import from Strong, Hevy and more", detail: "Bring your training history.", when: "now", preview: <ImportPreview /> },
        { title: "Energy expenditure", detail: "What your training and day burn.", when: "next", preview: <TrendWeightPreview /> },
        { title: "Wearables", detail: "Heart rate and activity from your watch.", when: "later", preview: <WearablesPreview /> },
        { title: "Work with your coach", detail: "Share workouts and get programmes.", when: "later", pro: true, preview: <CoachPreview /> },
        { title: "Form feedback from video", detail: "Film a set, get notes on your form.", when: "later", pro: true, preview: <FormFeedbackPreview /> },
      ]}
    />
  );
}
