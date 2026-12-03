import { fireEvent, render, screen } from "@testing-library/react";
import { AuthorAvatar, RepoOwnerIcon } from "./AuthorAvatar";

describe("AuthorAvatar", () => {
  it("cascades through candidate URLs on error before falling back to initials", () => {
    render(
      <AuthorAvatar
        displayName="seaG7"
        avatarColor="#8957e5"
        candidates={["https://github.com/seaG7.png?size=80", "https://www.gravatar.com/avatar/abc?s=80&d=404"]}
        onlineEnabled={true}
      />
    );

    const img1 = screen.getByAltText("seaG7") as HTMLImageElement;
    expect(img1.src).toBe("https://github.com/seaG7.png?size=80");

    fireEvent.error(img1);
    const img2 = screen.getByAltText("seaG7") as HTMLImageElement;
    expect(img2.src).toBe("https://www.gravatar.com/avatar/abc?s=80&d=404");

    fireEvent.error(img2);
    expect(screen.queryByAltText("seaG7")).toBeNull();
    expect(screen.getByText("SE")).toBeTruthy();
  });

  it("renders repo owner icon and falls back cleanly on error", () => {
    render(
      <RepoOwnerIcon
        ownerName="MyOrg"
        ownerAvatarUrl="https://github.com/MyOrg.png?size=64"
        onlineEnabled={true}
      />
    );
    const img = screen.getByAltText("MyOrg") as HTMLImageElement;
    expect(img.src).toBe("https://github.com/MyOrg.png?size=64");
    fireEvent.error(img);
    expect(screen.getByText("MY")).toBeTruthy();
  });
});
