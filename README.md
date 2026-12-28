# The Aethercrypt: Crowfeed — v2.0 Archive Update

Crowfeed is a **local social-network simulator** for fictional identities and roleplay. It does not publish to the Internet and does not connect to real social accounts.

## Run locally

1. Extract the ZIP.
2. Open the `aethercrypt-crowfeed` folder in Visual Studio Code.
3. Install the **Live Server** extension (Ritwick Dey), if needed.
4. Right-click `index.html` and choose **Open with Live Server**.

You can also open `index.html` directly, but Live Server is recommended for the service worker/PWA features.

## v2.0 features

- Identity manager with search, custom folders, and moving identities between folders.
- Explore with **Follow / Following**, mute/unmute, and search for accounts, posts, hashtags, and mentions.
- Search result sorting by newest, oldest, or likes.
- System customization separated from profile editing.
- Profile editing is available from **My Profile → Edit Profile**, including manual follower/following totals, avatar, banner, biography, and profile color.
- Edit your own posts' text, publication date/time, and displayed like count.
- Click profile pictures to view the full image.
- Show or hide comments per post; commenters and replies display their identity avatars.
- Bookmarks and saved-posts view, plus per-identity drafts.
- Pinned posts, local media uploads, emoji, hashtags, and simulated private messages.
- Import/export JSON backups.
- Custom Aethercrypt favicon and updated PWA cache.

## Data and privacy notes

- All accounts, posts, folders, follows, messages, bookmarks, drafts, and settings are stored in the browser's local storage.
- “Public” means visible inside this local simulator, not publicly accessible on the Internet.
- Follows, follower counts, likes, and messages are simulated. Manual follower/following totals and manual post like counts are display controls, not real network statistics.
- Clearing browser data can erase Crowfeed. Export backups regularly, especially before replacing files or moving to another device.
- The service worker may keep an older cached version briefly. After updating, reload with **Ctrl + F5**; if necessary, clear the site's cached data in the browser.

**The Aethercrypt · Worlds forgotten. Stories eternal.**


## Crowfeed 2.3 — Feed & social features
- Inicio now includes every public post from every identity by default. Private posts remain visible only to their author. Optional filters: all posts, followed identities, or media posts. Muting no longer silently removes posts from the global home feed.
- Added repost toggles and a local notifications center for likes, comments, follows, and reposts.
- Added favicon.ico at the site root as well as PNG/SVG variants, with refreshed cache version.
- Posts whose author record is missing now remain visible with a fallback author label instead of disappearing.


## Crowfeed v2.5 — Archive & Social Update

- Identity organizer: folders and nested subfolders, with independent show/hide controls for characters in each level.
- Create Identity is placed above the folder list for quick access. Identity search checks names, handles, bios, folders and subfolders.
- Profile biographies no longer have an app-imposed character limit.
- Messages only list conversations that exist; use “Nueva” to start a direct conversation or select multiple identities to create a group chat.
- Profile includes a Reposts tab.
- Notifications are available in the desktop sidebar and mobile header, with a clear-notifications action.
- Polls support two to four options and one vote per identity.

All content remains local to this browser. Group conversations are simulated between identities stored in the same Crowfeed installation; this is not a real-time network service. Export a backup before replacing project files.


## Crowfeed v2.5 — Interface & profile refinement
- Notifications now have a permanent item in the main sidebar.
- Data & privacy tools moved into Personalization.
- New identities can be created with avatar, banner, and initial follower/following counts.
- Biography input has no app-imposed character limit.
- Post and comment management actions are grouped under a three-dot menu.
- Post editor supports manual repost counts.
- Personalization includes adjustable interface font size.
- Identity folders have refreshed styling and the empty Unsorted folder is hidden.


## Crowfeed v2.5 — Identity & chat refinement

- Assign a folder and optional subfolder while creating an identity.
- Reworked sticky identity-manager controls and themed scrollbars/select menus.
- Conversation list now shows participant avatars, clearer direct/group labels, and a top-level start-conversation button.
- Individual and group conversations have a three-dot menu to edit, pin/unpin, and delete. Group editing supports changing the name and participants.
- Pinned conversations remain at the top of the inbox.

The application remains a local browser simulator. Back up your data before replacing files.


## v2.7 — Privacy & Storytelling Update

- Public/private identity setting, with private identity content limited to the active identity and identities it follows. This is a local simulator rule, not server-side security.
- Nested subfolders, identity placement, folder/subfolder deletion, and custom organization.
- Quick Reply As identity switchers for posts, comments, and messages.
- Image attachments in conversations; own-message edit/delete controls.
- Quote-reposts, CW/spoiler shields, custom post dates, future scheduled publication while Crowfeed is open, and fictional era labels with an Explore timeline view.
- Trending hashtag and Who to Follow widgets in the right sidebar.
- Clickable hashtags and @mentions, profile popups, custom role badges.
- Export a post as a clean PNG card from its ··· menu.

All content remains local to this browser. Private-account visibility is simulated and must not be treated as real access control.


## v2.7 refinements
- Post PNG export now uses active theme colors, includes author/comment avatars, badges, engagement counts, polls, quote previews, and nested replies. Spoiler content remains hidden until revealed.
- Export dialog supports optional replies and a customizable filename.
- Added visible fictional-era pills, CW labels, nested inline reply composer with Reply As, Escape-to-close behavior, and safer quote-post handling for private sources.
- Fixed local datetime formatting for editing posts, poll voting as the selected identity, hashtag indexing in polls/quotes, and scheduled-post refresh after reopening.
