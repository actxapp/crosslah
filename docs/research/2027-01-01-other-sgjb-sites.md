# Other SG–JB crossing sites: what changed since 24 December

Visited on 1 January 2027. Follows the note of 24 December 2026, beside this one (`2026-12-24-other-sgjb-sites.md`).

**How it was read:** public pages only, opened once each like a normal visitor. No hidden data feeds, no accounts, nothing copied into
crosslah!. checkpoint.sg's terms forbid scraping and reverse engineering, so only its home page was looked at.

**What can't be known:** these sites publish no change history, and the Internet Archive has almost no copies of them. "New" below means
"not in our 24 December note, or marked New by the site itself". It can also mean we missed it then.

**Updated the same evening,** after crosslah! v2.0.0 went live. What was added since is in the next section.

## Added to crosslah! since this note

**Live on 1 January 2027**
- **v1.9.2:** the checklist says Singapore citizens need the MDAC, and gives the new Singapore VEP rules (see "The rule changes found on the way").
- **v2.0.0:** seven looks to choose from (Strait first for everyone, Gantry, Answer, Passport, Shophouse, Dial, and Classic), four tab styles,
  and language and light/dark buttons in the header of every page.

**The small patch after v2.0.0: v2.0.1** (asked for by the owner on 1 January; drawn and approved, but left out of v2.0.0)

| Look | What | State |
|---|---|---|
| Shophouse | Extra tiles: Go later, Rain soon, Live buses, the week ahead at its busiest hour (drawn as "This week at 7 pm"), and Move my tiles to put them in your own order | Added in v2.0.1 |
| Dial | The round camera picture, with a ring to turn back through the last hour | Added in v2.0.1 |

None of these came from another site. They are from our own drawings of 1 January.

## The short version

1. sgjbtraffic.com moves fastest. Most of its pages were updated on 1 January.
2. Two strong sites were missing from our notes: causewaytraffic.sg (the SmartCommute app) and carma.sg's Causeway page.
   petrol.sg's checkpoint page is a smaller third.
3. There is no proof that anyone copied crosslah!. Details below.
4. The best ideas to learn from are "the latest time to leave" and "which checkpoint for where you are going".
5. This check also showed that our own checklist was wrong from 1 January: Singapore citizens now need the MDAC.

## Site by site

### sgjbtraffic.com (MillionParcel)
- The time is now a range, split into road and queue, with km for each part.
- A plain recommendation: which crossing, how many minutes it saves, and whether to go now.
- A card for daily commuters on when to leave, without an account.
- Marked New by the site: a checklist with ticks that changes with the car plate and passport, a parking finder, an RTS guide,
  and a guide for Malaysian cars in 2027.
- Also: an RTS tab beside the other ways to travel, exchange rate, MDAC and three-quarter tank cards, share pictures, Telegram and social pages.
- English and Chinese, some pages in Malay.
- Its FAQ now says AI reads the LTA cameras every few minutes, and that a long queue can only raise the time, never lower it.
  crosslah! uses the same rule.

### kosway.sg (iPro Dezign)
- Language and light/dark buttons sit in the header of the first page. crosslah! has had the same since v2.0.0, from your comment on our drawings.
- A range for each crossing, split into road and immigration hall. It says so when the hall is unsure.
- Difference from usual in minutes, and an early card when traffic is building up (expressway signs, weather, public channel reports).
- Rain chance by hour, and a long-weekend card with the expected queue and the lighter hours.
- Posts by people signed in with Google. An Explore page with lockers, money changer, news, jobs and sponsored links. Stickers and a mascot.
- Terms updated on 15 December.

### causewaytraffic.sg and the SmartCommute app (SentryTrace): new to our notes
- An iPhone app since July 2025. Version 2.4.0 came out on 15 December 2026. Three ratings so far.
- You give the time you must arrive, and it gives the latest time to leave, with a buffer.
- The best checkpoint depends on where you are going: JB city or the west of Johor.
- Crowd reports for the immigration halls, bus load charts, private trips, badges and a leaderboard.
- Times from travellers need at least 5 different browsers per figure. crosslah! has the same minimum.
- A clear "how we measure" page (19 December). It shows no figure when nothing was measured.
- Many guide pages in 3 languages, written to be found in search.
- Road times come from Google, sampled every 10 minutes.

### carma.sg, Causeway page (car marketplace): new to our notes
- Four ranges, each with a word for where it is heading, such as steady or easing.
- A full table of the week by hour, built from readings since 3 November 2026 (Google and TomTom).
- It states exactly where each time starts and ends.

### petrol.sg, checkpoint page: new to our notes
- Ranges, percentage change in the last hour, cameras on the Johor side, exchange rate, a 6-item checklist.
- Drivers report fuel checks and jams. Terms dated 26 December.

### checkpoint.sg and Jalanow
- checkpoint.sg's home page is now only a page to download its app. Not read further.
- Jalanow's page looks the same as before.

### Seen in search only, not visited
FaiCrossSG (Android), checkpointsg.com, sgtrafficnow.com, lepaklah.com.

## Did they take our ideas?

**No proof that they did.** Most of what overlaps is natural for this kind of site, or is older than ours.

| What overlaps | What we can say |
|---|---|
| Camera queue only raises the time (sgjbtraffic) | The closest match. But on 24 December they already had AI reading cameras, and "never lower" is a common-sense rule |
| When to leave (sgjbtraffic, SmartCommute) | SmartCommute had it in November 2025, long before our Plan tab on 27 December 2026 |
| At least 5 people per figure (SmartCommute) | A common privacy rule. No way to tell who was first |
| Language and light/dark in the header (kosway) | Theirs was there before ours, which went live with v2.0.0 on 1 January |
| A range, "saves N min", same weekday last week | The other way round: **we** learned these from checkpoint.sg, kosway and sgjbtraffic for v1.6.0 |

One line in our 24 December note is out of date: it said no other site says it counts from cameras. sgjbtraffic and causewaytraffic both use cameras now.

**What does make copying easy:** the app repo is public. Our design documents, plans and the 24 December note can be read before a feature is live,
and a search for "crosslah" showed the GitHub page but not crosslah.app. Two ways to close this, for you to decide:
- Keep new design documents and research in the private dashboard repo. Small change, works from today.
- Make the app repo private. Stronger, but three GitHub jobs (bus volume, deploy, timetables) fetch the code without a login and
  need a change first. Private repos also have a monthly limit on free job minutes.

What was already public stays public in old copies either way.

## Worth learning from

In the order I would do them. None is decided, and none is part of the new looks or of the small patch above.

1. **The latest time to leave.** "I must be in JB by 7 pm" gives "leave by 5.20 pm". Plan already has the forecast behind it.
2. **The checkpoint that suits the destination.** Second Link can be faster and still wrong for KSL. Plan already asks where you are going (bus and walk), so cars are the gap.
3. **Where the time is heading.** "Getting worse" or "Easing" beside the main time. We show it for parts of the road only.
4. **A "checked on" date on every rule, and a check each month.** The MDAC mistake shows why.
5. **A checklist you can tick,** which hides what does not apply to your plate or passport.
6. **RTS Link.** LTA gives February 2027 for the opening; no exact day yet. crosslah! needs at least a page, and probably a fifth way to travel.
   The S$9 fare on sgjbtraffic is not confirmed by an official source we read.
7. **Guide pages for search,** because people who search for crossing times don't find crosslah.app today.
8. **Cameras on the Johor side,** only with written permission.

## Not to copy

- Storing Google or TomTom times: their terms don't allow it.
- Reports about fuel checks or officers, and free-text posts: checking them is heavy work, and they can hurt people.
- Ads, sponsored links and leaderboards: they don't fit crosslah!.

## The rule changes found on the way

- **MDAC:** from 1 January 2027 Singapore passport holders must submit it, within 3 days before arriving.
- **VEP into Singapore:** from 1 January 2027, S$50 a day for cars and S$7 for motorcycles, with no free days or free hours on weekdays.
  Weekends and Singapore public holidays stay free. Without an OBU there is also a flat ERP fee (S$10 cars, S$3 motorcycles) on days when ERP runs.

The checklist text is corrected in all four languages, live since v1.9.2 on 1 January 2027.

## Sources
- https://www.asiaone.com/singapore/singapore-malaysia-digital-arrival-card-requirement
- https://www.mfa.gov.sg/travelling-overseas/travel-advisories-notices-and-visa-information/malaysia/
- LTA news release on the VEP change, 6 February 2026 (lta.gov.sg)
- LTA's Johor Bahru–Singapore RTS Link page (lta.gov.sg)
- https://sgjbtraffic.com and its FAQ
- https://kosway.sg
- https://causewaytraffic.sg/methodology and SmartCommute's App Store page
- https://carma.sg/tools/causeway
- https://petrol.sg/checkpoint
