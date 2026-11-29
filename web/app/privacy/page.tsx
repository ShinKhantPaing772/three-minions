import type { Metadata } from "next";
import Link from "next/link";

import { ConsentChoice } from "@/components/ConsentChoice";
import { PageHeader } from "@/components/PageHeader";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Privacy and terms",
  description: "What Fergie's site keeps about you, who sees it, and the rules for posting.",
  path: "/privacy",
});

export default function Privacy() {
  return (
    <div className="space-y-12">
      <PageHeader eyebrow="Updated 28 November 2026" title="Privacy and terms">
        <p>
          Fergie is a made-up town, and this site is a demo of a portal it could run. Anyone can sign in with the demo
          admin account, so please don&apos;t enter real personal details.
        </p>
      </PageHeader>

      <section id="privacy" className="scroll-mt-36 space-y-5">
        <h2 className="section-title">Privacy</h2>
        <ul className="max-w-3xl list-disc space-y-3 pl-5">
          <li>
            <strong>We count visits</strong> to learn what the town needs and to show businesses how people find them.
            If you choose Accept, your browser keeps a random ID (plus one for each tab) so we count you once, and visits
            made while you&apos;re signed in are linked to your account. If you choose Count me out, a visit still counts,
            but only in anonymous totals. We ask again after six months.
          </li>
          <li>
            <strong>A visit records</strong> the page, any search you send, clicks on a business&apos;s call, website,
            directions or booking buttons, whether you&apos;re on a phone or a computer, and what kind of site sent you here.
          </li>
          <li><strong>No cookies.</strong> Your choice, those IDs and your sign-in are kept in your browser&apos;s own storage.</li>
          <li>
            <strong>Your IP address</strong> is never saved to our database. To slow down spam, the server keeps it in
            memory until it restarts. As with any website, our hosts may log it, and OpenStreetMap sees it when a map loads.
          </li>
          <li>
            <strong>Businesses see totals, never you.</strong> Owner insights never show a group of fewer than 5 people,
            and a town need appears only once 10 or more people have searched for it.
          </li>
          <li>
            <strong>An account keeps</strong> your display name, your email and a scrambled (hashed) password. Your display
            name appears next to what you post. Only admins see what you write in a claim or a report.
          </li>
          <li>
            <strong>Who else handles your visit:</strong> Vercel, Render and Neon host the site, and map images load
            from <a href="https://www.openstreetmap.org/copyright" className="link">OpenStreetMap</a>. There are no ads
            and we don&apos;t sell data. Only what you type into Ask Fergie goes to an AI service (see below).
          </li>
          <li id="assistant" className="scroll-mt-36">
            <strong>Ask Fergie</strong> sends your question and the conversation&apos;s last few messages to our AI provider,
            Spur, with the public listings its search found. It doesn&apos;t send who you are: no sign-in, visitor ID or
            consent choice goes with it. This site doesn&apos;t save your questions or the answers. The conversation stays in
            this browser tab until you close the tab or press Start over. Spur&apos;s own terms cover what it keeps, so leave
            out personal details. Board posts, replies and shoutouts are residents&apos; own words, and are never sent to it.
          </li>
          <li id="registration" className="scroll-mt-36">
            <strong>Registering for an event</strong> keeps the name you put on the ticket, how many people it&apos;s for,
            whether you cancelled it, and when it was checked in at the door. If you&apos;re signed in, it&apos;s linked to your
            account and shows under My tickets whenever you sign in, and nothing about it is kept in your browser.
            Organizers see only totals. They see the name on a ticket only when they scan it at the door. Anyone with your
            ticket&apos;s link can open or cancel it. Without an account, this browser keeps the link for you until you press
            Forget on this device on the ticket; on a shared computer, do that before you leave.
          </li>
          <li>
            <strong>Wallet passes:</strong> Add to Google Wallet sends the event&apos;s details, the name on your ticket and its
            code to Google, and only when you press it. Adding a ticket to Apple Wallet happens on your iPhone, from the QR
            code, so this site sends Apple nothing.
          </li>
          <li><strong>Not built yet:</strong> a way to delete your account or download your data.</li>
        </ul>
        <ConsentChoice />
      </section>

      <section id="terms" className="scroll-mt-36 space-y-5">
        <h2 className="section-title">Terms</h2>
        <ul className="max-w-3xl list-disc space-y-3 pl-5">
          <li>Business details are shown as we have them. Check with the business before you make a trip.</li>
          <li>
            Board posts, business claims, and edits from anyone but a business&apos;s verified owner wait for an admin.
            Replies and comments with vulgar words are refused.
          </li>
          <li>Don&apos;t share anyone&apos;s private information, attack or insult people, or post spam or ads.</li>
          <li>
            Admins can edit or remove anything, and they give a reason when they turn down or remove something of yours.
            You&apos;ll see it under <Link href="/requests" className="link">My requests</Link>, where you can appeal a
            removed reply or comment once.
          </li>
          <li>
            Verified owners keep their own business details accurate. Every fact shows where it came from and when it was
            checked, and anyone can report a mistake, with or without an account.
          </li>
          <li>Links to other sites lead to those sites&apos; own rules.</li>
        </ul>
      </section>
    </div>
  );
}
