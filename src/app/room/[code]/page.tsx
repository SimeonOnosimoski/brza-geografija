import { RoomScreen } from "@/components/room/RoomScreen";
import { normalizeRoomCode } from "@/lib/room/api";

/**
 * A room is read from the URL and then from Supabase, so there is no useful
 * static shell: let the navigation wait for the real page.
 */
export const instant = false;

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  return <RoomScreen code={normalizeRoomCode(code)} />;
}
