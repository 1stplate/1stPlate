import { AdminLiftReviews } from "@/components/admin-lift-reviews";
import { AdminUsers } from "@/components/admin-users";

export default function AdminHome() {
  return (
    <div className="flex flex-col gap-8">
      <AdminLiftReviews />
      <AdminUsers />
    </div>
  );
}
