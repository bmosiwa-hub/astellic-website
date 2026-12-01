import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Send Astellic a message.",
};

const field =
  "w-full border border-gray-200 rounded-lg px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-brand-gold";

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  // Links from HP-Hub ("Need deeper analysis?") pass the topic so the message starts with it.
  const subject = (await searchParams).subject?.replace(/[\r\n]+/g, " ").trim().slice(0, 200);

  return (
    <section className="py-16 sm:py-20 px-6">
      <div className="max-w-xl mx-auto">
        <h1 className="text-3xl font-bold text-brand-navy mb-6">Send a Message</h1>
        <form action="mailto:partnerships@astellic.com" method="POST" encType="text/plain" className="space-y-5">
          <div>
            <label className="block text-base font-medium mb-1" htmlFor="name">
              Name
            </label>
            <input id="name" name="name" type="text" required className={field} placeholder="Your full name" />
          </div>

          <div>
            <label className="block text-base font-medium mb-1" htmlFor="email">
              Email
            </label>
            <input id="email" name="email" type="email" required className={field} placeholder="you@organisation.org" />
          </div>

          <div>
            <label className="block text-base font-medium mb-1" htmlFor="organisation">
              Organisation
            </label>
            <input id="organisation" name="organisation" type="text" className={field} placeholder="Your organisation" />
          </div>

          <div>
            <label className="block text-base font-medium mb-1" htmlFor="message">
              Message
            </label>
            <textarea
              id="message"
              name="message"
              rows={6}
              required
              defaultValue={subject ? `${subject}\n\n` : undefined}
              className={`${field} resize-none`}
              placeholder="Tell us about your priorities and how we might support you..."
            />
          </div>

          <button
            type="submit"
            className="w-full bg-brand-gold hover:bg-brand-gold/90 text-white py-3 rounded-lg font-medium text-lg transition-colors"
          >
            Send Message
          </button>
        </form>
      </div>
    </section>
  );
}
