import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, HelpCircle, ChevronRight } from 'lucide-react';
import { BLOG_POSTS } from '../data/blogRegistry';
import { updatePageSeo, buildBlogArticleSchema } from '../lib/seo';
import { useDiscovery } from '../context/DiscoveryContext';
import { RestaurantCard } from '../components/RestaurantCard';
import { FoodItemCard } from '../components/FoodItemCard';
import { loadMasterSeedData } from '../lib/supabase';

interface BlogPostDetailProps {
  slug: string;
  navigate: (path: string) => void;
}

export const BlogPostDetail: React.FC<BlogPostDetailProps> = ({ slug, navigate }) => {
  const { engine } = useDiscovery();
  const [, setHydrated] = useState(0);
  const article = BLOG_POSTS.find((p) => p.slug === slug);

  useEffect(() => {
    if (engine.getAllRestaurants().length < 50) {
      loadMasterSeedData()
        .then(() => setHydrated((v) => v + 1))
        .catch(() => {});
    }
  }, [engine]);

  useEffect(() => {
    if (!article) {
      updatePageSeo({
        title: 'Blog Article Not Found | Menu Maps',
        description: 'Explore verified counter menus and local dining hubs across Delhi NCR.',
        noIndex: true,
      });
      return;
    }

    updatePageSeo({
      title: article.metaTitle || `${article.title} | Menu Maps`,
      description: article.metaDescription,
      keywords: [article.targetKeyword, ...(article.secondaryKeywords || [])],
      canonicalUrl: `https://menumaps.in/blog/${article.slug}`,
      ogImage: article.heroImage,
      ogType: 'article',
      jsonLd: buildBlogArticleSchema(article),
    });
  }, [article]);

  if (!article) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] py-16 px-4 text-center">
        <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EAE5DD] p-8 space-y-4">
          <BookOpen className="w-10 h-10 text-[#FF5A36] mx-auto" />
          <h1 className="font-heading text-2xl font-bold text-[#1C1917]">Article Not Published Yet</h1>
          <p className="text-sm text-[#57534E]">
            Check out our live food decision guides or explore verified Delhi NCR dining hubs.
          </p>
          <button
            type="button"
            onClick={() => navigate('/guides')}
            className="px-5 py-2.5 rounded-2xl bg-[#FF5A36] text-white text-xs font-bold cursor-pointer"
          >
            Go to Food Guides
          </button>
        </div>
      </div>
    );
  }

  const embeddedRestaurants = (article.embeddedRestaurantSlugs || [])
    .map((s) => engine.getRestaurantBySlug(s))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  const embeddedDishes = (article.embeddedDishSlugs || [])
    .map((s) => {
      const dish = engine.getDishBySlug(s);
      const rest = dish ? engine.getRestaurantById(dish.restaurant_id) : undefined;
      return dish && rest ? { dish, rest } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <div className="min-h-screen bg-[#FAF8F5] py-8 px-4 sm:px-6">
      <article className="max-w-4xl mx-auto space-y-8">
        <nav className="flex items-center gap-1.5 text-xs text-[#78716C]">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="hover:text-[#FF5A36]"
          >
            Home
          </a>
          <ChevronRight className="w-3 h-3" />
          <a
            href="/blog"
            onClick={(e) => {
              e.preventDefault();
              navigate('/blog');
            }}
            className="hover:text-[#FF5A36]"
          >
            Blog
          </a>
          <ChevronRight className="w-3 h-3" />
          <span className="truncate text-[#1C1917] font-semibold">{article.title}</span>
        </nav>

        <header className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-10 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-orange-50 text-[#D8350F] font-bold">
              {article.pillarCategory}
            </span>
            <span className="text-[#78716C]">{article.readTime} · Updated {article.updatedDate}</span>
          </div>
          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-[#1C1917] leading-tight">
            {article.title}
          </h1>
          <p className="text-base text-[#57534E] leading-relaxed">{article.summary}</p>
          {article.heroImage && (
            <img
              src={article.heroImage}
              alt={article.heroAlt || article.title}
              className="w-full h-64 sm:h-80 object-cover rounded-2xl border border-[#EAE5DD]"
            />
          )}
        </header>

        <div className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-10 space-y-6">
          {article.blocks.map((block, idx) => {
            if (block.type === 'heading') {
              return (
                <h2 key={idx} className="font-heading text-2xl font-bold text-[#1C1917] pt-2">
                  {block.text}
                </h2>
              );
            }
            if (block.type === 'paragraph') {
              return (
                <p key={idx} className="text-base text-[#44403C] leading-relaxed">
                  {block.text}
                </p>
              );
            }
            if (block.type === 'callout') {
              return (
                <div key={idx} className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] p-5">
                  <div className="font-bold text-sm text-[#C2410C] mb-1">{block.title}</div>
                  <p className="text-sm text-[#44403C]">{block.text}</p>
                </div>
              );
            }
            if (block.type === 'checklist') {
              return (
                <ul key={idx} className="space-y-2">
                  {block.items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-[#44403C]">
                      <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              );
            }
            if (block.type === 'priceComparisonTable') {
              return (
                <div key={idx} className="overflow-x-auto rounded-2xl border border-[#EAE5DD]">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#FAF8F5] border-b border-[#EAE5DD] text-[#57534E]">
                      <tr>
                        <th className="px-4 py-3 font-bold">Dish</th>
                        <th className="px-4 py-3 font-bold">Venue / Area</th>
                        <th className="px-4 py-3 font-bold text-[#0F766E]">Counter Price</th>
                        <th className="px-4 py-3 font-bold text-stone-400">App Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE5DD]">
                      {block.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-4 py-3 font-semibold text-[#1C1917]">{row.item}</td>
                          <td className="px-4 py-3 text-[#57534E]">{row.cafeOrArea}</td>
                          <td className="px-4 py-3 font-bold text-[#0F766E]">₹{row.counterPrice}</td>
                          <td className="px-4 py-3 text-stone-400 line-through">₹{row.appPrice}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            return null;
          })}
        </div>

        {embeddedRestaurants.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-heading text-2xl font-bold text-[#1C1917]">
              Featured Verified Venues
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {embeddedRestaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} navigate={navigate} layout="horizontal" />
              ))}
            </div>
          </section>
        )}

        {embeddedDishes.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-heading text-2xl font-bold text-[#1C1917]">
              Featured Counter-Rate Dishes
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {embeddedDishes.map(({ dish, rest }) => (
                <FoodItemCard key={dish.id} item={dish} restaurant={rest} navigate={navigate} />
              ))}
            </div>
          </section>
        )}

        {article.relatedHubPaths && article.relatedHubPaths.length > 0 && (
          <div className="bg-white rounded-3xl border border-[#EAE5DD] p-6 space-y-3">
            <h2 className="font-heading text-lg font-bold text-[#1C1917]">
              Explore Matching Directory Hubs
            </h2>
            <div className="flex flex-wrap gap-2">
              {article.relatedHubPaths.map((hub) => (
                <a
                  key={hub.path}
                  href={hub.path}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(hub.path);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#FAF8F5] hover:bg-orange-50 border border-[#EAE5DD] text-xs font-semibold text-[#1C1917]"
                >
                  {hub.label} &rarr;
                </a>
              ))}
            </div>
          </div>
        )}

        {article.faqs && article.faqs.length > 0 && (
          <section className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-8 space-y-4">
            <h2 className="font-heading text-xl font-bold text-[#1C1917] flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#FF5A36]" />
              <span>Frequently Asked Questions</span>
            </h2>
            <div className="space-y-4">
              {article.faqs.map((fq, idx) => (
                <div key={idx} className="pb-4 border-b border-[#F5F1EB] last:border-b-0 last:pb-0">
                  <h3 className="font-bold text-sm text-[#1C1917] mb-1">{fq.q}</h3>
                  <p className="text-sm text-[#57534E] leading-relaxed">{fq.a}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <div>
          <button
            type="button"
            onClick={() => navigate('/blog')}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Stories</span>
          </button>
        </div>
      </article>
    </div>
  );
};
