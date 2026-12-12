# NamePaste Helper — Privacy Policy

Last updated: December 12, 2026

NamePaste Helper is a browser extension that helps you write personalized LinkedIn connection requests, InMails, replies and messages about a post. This page explains what data it uses and where that data goes.

## What the extension reads

When you use it on a LinkedIn profile page, the extension reads what is shown on that page:

- the person's name, headline, About section, Experience section, and Education section
- the Connect button and the invitation box, so it can fill in your note
- the Message button and the message box it opens, so it can fill in your InMail

When you click one of its mood buttons on LinkedIn's messaging page, it reads the conversation that is open: the other person's name and the last 10 messages.

On pages that show posts, such as your feed, it adds an Outreach button next to Send under each post written by a person. It reads a post only when you click that button and pick a template: the author's name, the link to their profile, and the text of the post. It then opens the author's profile in a new tab and reads it as described above.

It is loaded on `linkedin.com` pages only, because LinkedIn moves between pages without reloading. It acts on profile pages, pages that show posts, the messaging page, and LinkedIn's "Sent invitations" page, and does nothing on the rest.

## What the extension stores

Everything is stored only in your own browser, using the browser's extension storage:

- your message templates, your prompts for the AI parts of a template, and your description
- your API key for Claude, OpenAI or Gemini, if you add one, and the provider and model you chose
- your settings, such as whether the extension is on
- for a moment, the post you clicked Outreach on (author's name and post text), kept in memory until the profile tab it opened has picked it up; it is never written to disk
- a short list of the last 20 profiles the batch worked on (name, profile link, and whether it succeeded), so the extension can report problems

The developer does not run any server and never receives this data.

## Where data is sent

**Static mode** sends nothing anywhere. The message is built in your browser.

**AI features** are optional and only work if you add your own API key. You choose one provider, and data goes only to that one:

- Claude: Anthropic's API (`api.anthropic.com`). Privacy policy: https://www.anthropic.com/legal/privacy
- OpenAI: OpenAI's API (`api.openai.com`). Privacy policy: https://openai.com/policies/privacy-policy
- Gemini: Google's API (`generativelanguage.googleapis.com`). Privacy policy: https://policies.google.com/privacy

In Custom (AI) mode, for each profile the extension sends this to the provider you chose, to write the message or the AI parts of your template:

- the person's name, headline, About section, and Experience section, plus the Education section when your template has AI parts
- your template and the prompts you wrote for its AI parts
- the description you wrote about yourself
- your API key, so the provider can confirm the request is yours

When you use the Outreach button under a post with a template that has AI parts, it sends the same things, and also the text of that post. A post template with no AI parts sends nothing anywhere.

When you click a mood button on the messaging page, it sends this to the provider you chose, to draft a reply:

- the other person's name and the last 10 messages of the open conversation
- anything you typed in the message box as notes for the reply
- the description you wrote about yourself
- your API key

Each provider handles that data under its own terms and privacy policy.

The extension sends no data anywhere else. It does not use analytics, ads, or tracking.

## What the extension does not do

- It does not sell or share your data.
- It does not use your data for anything other than writing your messages and sending your connection notes.
- It does not use your data to decide creditworthiness or for lending.

## Removing your data

Remove the extension from your browser, or clear its data in the browser's extension settings. This deletes everything it stored.

## Changes

If this policy changes, the new version will be posted at this same address with a new date.

## Contact

Questions about this policy can be sent through the support link on the extension's Microsoft Edge Add-ons store page.
