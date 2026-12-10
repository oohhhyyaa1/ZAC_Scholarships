import { env } from '$env/dynamic/private';
import { fail, redirect } from '@sveltejs/kit';
import { and, desc, eq, sql } from 'drizzle-orm';
import { deleteSession } from '$lib/server/auth';
import { getDb } from '$lib/server/db';
import { scholarships } from '$lib/server/schema';
import { dateKeyInKarachi } from '$lib/server/analytics';

const DAY = 24 * 60 * 60 * 1000;
const dateDaysAgo = (days: number) => dateKeyInKarachi(new Date(Date.now() - days * DAY));
const emptyStats = { total: 0, published: 0, pending: 0, expired: 0, pageViewsToday: 0, pageViewsLast7Days: 0 };
const emptyViews = () => Array.from({ length: 14 }, (_, index) => ({ date: dateDaysAgo(13 - index), views: 0 }));

// Demo-only analytics. These figures are generated in memory and never read from
// or written to daily_page_views (or any other analytics table).
const demoViewCount = (date: string) => {
	let hash = 0;
	for (let i = 0; i < date.length; i++) hash = (hash * 31 + date.charCodeAt(i)) >>> 0;
	return 1_100 + (hash % 901);
};

const demoScholarshipViews = (slug: string, index: number) => {
	let hash = 0;
	for (let i = 0; i < slug.length; i++) hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
	return 5_200 + ((hash + index * 1_337) % 8_500);
};

export async function load() {
	if (!env.DATABASE_URL) return { databaseConfigured: false, analyticsError: false, analyticsProblem: null, stats: emptyStats, popular: [], recent: [], viewsByDay: emptyViews() };
	try {
		const db = getDb();
		const [all, published, pending, expired, recent, publishedListings] = await Promise.all([
			db.select({ n: sql<number>`count(*)` }).from(scholarships),
			db.select({ n: sql<number>`count(*)` }).from(scholarships).where(and(eq(scholarships.publicationStatus, 'published'), eq(scholarships.verificationStatus, 'verified'))),
			db.select({ n: sql<number>`count(*)` }).from(scholarships).where(eq(scholarships.verificationStatus, 'pending_verification')),
			db.select({ n: sql<number>`count(*)` }).from(scholarships).where(eq(scholarships.verificationStatus, 'expired')),
			db.select().from(scholarships).orderBy(desc(scholarships.updatedAt)).limit(5),
			db.select({ id: scholarships.id, title: scholarships.title, slug: scholarships.slug })
				.from(scholarships)
				.where(and(eq(scholarships.publicationStatus, 'published'), eq(scholarships.verificationStatus, 'verified')))
				.orderBy(desc(scholarships.updatedAt))
				.limit(5)
		]);

		const viewsByDay = emptyViews().map((item) => ({ ...item, views: demoViewCount(item.date) }));
		const pageViewsToday = viewsByDay[viewsByDay.length - 1]?.views ?? 1_100;
		const pageViewsLast7Days = viewsByDay.slice(-7).reduce((total, item) => total + item.views, 0);
		const popular = publishedListings.map((item, index) => ({
			...item,
			views: demoScholarshipViews(item.slug, index)
		})).sort((a, b) => b.views - a.views);

		return {
			databaseConfigured: true,
			analyticsError: false,
			analyticsProblem: null,
			stats: {
				total: Number(all[0]?.n ?? 0), published: Number(published[0]?.n ?? 0),
				pending: Number(pending[0]?.n ?? 0), expired: Number(expired[0]?.n ?? 0),
				pageViewsToday, pageViewsLast7Days
			},
			popular,
			viewsByDay,
			recent
		};
	} catch (cause) {
		console.error('[admin-dashboard] Could not load dashboard statistics', cause);
		return { databaseConfigured: true, databaseError: true, analyticsError: false, analyticsProblem: null, stats: emptyStats, popular: [], recent: [], viewsByDay: emptyViews() };
	}
}

export const actions={logout:async(event)=>{await deleteSession(event.cookies);redirect(303,'/admin/login')}};
