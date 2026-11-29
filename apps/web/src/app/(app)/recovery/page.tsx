import { ComingSoon } from "@/components/coming-soon";
import { CheckInPreview, ConnectionsPreview, LabsPreview, SessionsPreview, SleepPreview } from "@/components/soon-previews";

export default function RecoveryPage() {
  return (
    <ComingSoon
      title="Recovery"
      icon="recovery"
      intro="Sleep, stress and the time you spend switching off, read alongside your training and food. Planned, not built yet."
      planned={[
        { title: "Sleep from your phone or watch", detail: "Through Apple Health and Health Connect.", when: "next", preview: <SleepPreview /> },
        { title: "Blood work", detail: "Lab results over time, against reference ranges.", when: "next", preview: <LabsPreview /> },
        { title: "Mood and stress check-ins", detail: "A few seconds a day.", when: "later", preview: <CheckInPreview /> },
        { title: "Breathing and meditation", detail: "Time a session here, or log one.", when: "later", preview: <SessionsPreview /> },
        { title: "Connections across your data", detail: "How sleep and stress track with training and food.", when: "later", preview: <ConnectionsPreview /> },
      ]}
    />
  );
}
