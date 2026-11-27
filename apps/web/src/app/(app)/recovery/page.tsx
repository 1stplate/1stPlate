import { ComingSoon } from "@/components/coming-soon";

export default function RecoveryPage() {
  return (
    <ComingSoon
      title="Recovery"
      icon="recovery"
      intro="Sleep, stress and the time you spend switching off, read alongside your training and nutrition. This area is planned but not built yet."
      planned={[
        { title: "Sleep from your phone or watch", detail: "Through HealthKit and Health Connect in the mobile app" },
        { title: "Mood and stress check-ins", detail: "A few seconds a day, on your own scale" },
        { title: "Meditation and breathing sessions", detail: "Log them, or time them here" },
        {
          title: "Biomarkers and blood work",
          detail: "Lab results such as lipids, glucose, HbA1c, ferritin and vitamin D, tracked over time against reference ranges",
        },
        { title: "Connections across your data", detail: "How sleep and stress track with training load and food" },
      ]}
    />
  );
}
