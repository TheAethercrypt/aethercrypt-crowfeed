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


## Crowfeed 2.2 — Feed & social features
- Inicio now includes every public post from every identity by default. Private posts remain visible only to their author. Optional filters: all posts, followed identities, or media posts. Muting no longer silently removes posts from the global home feed.
- Added repost toggles and a local notifications center for likes, comments, follows, and reposts.
- Added favicon.ico at the site root as well as PNG/SVG variants, with refreshed cache version.
- Posts whose author record is missing now remain visible with a fallback author label instead of disappearing.
