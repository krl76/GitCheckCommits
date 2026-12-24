import { useEffect, useState } from "react";
import { FolderGit2 } from "lucide-react";
import { getInitials } from "../../utils/format";
import { pickForeground } from "../../utils/themes";
import { useT } from "../../i18n";

interface AuthorAvatarProps {
  displayName: string;
  avatarColor: string;
  candidates?: string[];
  onlineEnabled: boolean;
  sizeClass?: string;
  textSizeClass?: string;
}

export function AuthorAvatar({
  displayName,
  avatarColor,
  candidates = [],
  onlineEnabled,
  sizeClass = "w-9 h-9",
  textSizeClass = "text-xs",
}: AuthorAvatarProps) {
  const [idx, setIdx] = useState(0);
  const candidatesKey = candidates.join("|");

  useEffect(() => {
    setIdx(0);
  }, [candidatesKey, onlineEnabled]);

  const currentUrl = onlineEnabled && idx < candidates.length ? candidates[idx] : null;

  if (currentUrl) {
    return (
      <img
        src={currentUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setIdx((i) => i + 1)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[var(--border-default)] bg-[var(--bg-surface)]`}
      />
    );
  }

  /*
   * The backend avatar palette is a fixed set of eight colours, so the
   * monogram foreground has to be chosen per colour: white on the amber and
   * cyan entries lands around 2.1-2.5:1 and is unreadable, and no theme can
   * fix a colour that does not come from the theme.
   */
  const hasHex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(avatarColor ?? "");

  return (
    <div
      style={{
        backgroundColor: hasHex ? avatarColor : "var(--accent-solid)",
        color: hasHex ? pickForeground(avatarColor) : "var(--accent-fg)",
      }}
      className={`${sizeClass} rounded-full flex items-center justify-center ${textSizeClass} font-bold shrink-0`}
    >
      {getInitials(displayName)}
    </div>
  );
}

interface RepoOwnerIconProps {
  ownerName?: string;
  ownerAvatarUrl?: string;
  onlineEnabled: boolean;
  sizeClass?: string;
}

export function RepoOwnerIcon({
  ownerName,
  ownerAvatarUrl,
  onlineEnabled,
  sizeClass = "w-6 h-6",
}: RepoOwnerIconProps) {
  const t = useT();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [ownerAvatarUrl, onlineEnabled]);

  if (onlineEnabled && ownerAvatarUrl && !failed) {
    return (
      <img
        src={ownerAvatarUrl}
        alt={ownerName || t("repoOwnerAlt")}
        title={ownerName || undefined}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-md object-cover shrink-0 border border-[var(--border-default)] bg-[var(--bg-canvas)]`}
      />
    );
  }

  if (ownerName) {
    return (
      <div
        title={ownerName}
        className={`${sizeClass} rounded-md flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border-default)] text-2xs font-semibold text-[var(--text-muted)] shrink-0`}
      >
        {getInitials(ownerName)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-md flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-muted)] shrink-0`}
    >
      <FolderGit2 className="w-3.5 h-3.5" />
    </div>
  );
}
