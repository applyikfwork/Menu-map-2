import React, { useEffect } from 'react';
import { BookOpen, ArrowRight, Sparkles, MapPin } from 'lucide-react';
import { BLOG_POSTS } from '../data/blogRegistry';
import { updatePageSeo } from '../lib/seo';

interface BlogHubProps {
  navigate: (path: string) => void;
}

export const BlogHub: React.FC<BlogHubProps> = ({ navigate }) => {
  const hasPosts = BLOG_POSTS.length > 0;

  useEffect(() => {
    updatePageSeo({
      title: 'Menu Maps Editorial Blog — Counter Price Comparisons & Food Trails',
      description:
        'Local Delhi NCR dining comparisons, metro food trails, work-from-cafe roundups, and real counter-rate guides by Menu Maps.',
      canonicalUrl: 'https://menumaps.in/blog',
      noIndex: !hasPosts,
    });
  }, [hasPosts]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] py-10 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-10 shadow-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-[#D8350F] text-xs font-bold uppercase tracking-wider mb-3">
            <BookOpen className="w-3.5 h-3.5" />
            Menu Maps Journal
          </span>
          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-[#1C1917] tracking-tight">
            Counter-Price Guides, Food Trails &amp; Work Cafes
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#57534E] max-w-2xl leading-relaxed">
            Honest comparisons between walk-in counter rates and inflated delivery app menus across Delhi NCR.
          </p>
        </div>

        {!hasPosts ? (
          <div className="bg-white rounded-3xl border border-[#EAE5DD] p-8 text-center space-y-5">
            <Sparkles className="w-10 h-10 text-[#FF5A36] mx-auto" />
            <h2 className="font-heading text-xl font-bold text-[#1C1917]">
              Editorial Stories Launching Soon
            </h2>
            <p className="text-sm text-[#57534E] max-w-lg mx-auto">
              Our data-backed counter food guides and interactive neighborhood hubs are live right now while upcoming editorial stories are prepared.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/guides')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#FF5A36] hover:bg-[#E14A28] text-white text-xs font-bold cursor-pointer"
              >
                <span>Browse Food Decision Guides</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/explore/hudson-lane')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#FAF8F5] border border-[#E7E2DA] text-[#1C1917] text-xs font-bold cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-[#0F766E]" />
                <span>Explore Locality Hubs</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {BLOG_POSTS.map((post) => (
              <article
                key={post.slug}
                className="bg-white rounded-3xl border border-[#EAE5DD] overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <img
                    src={post.heroImage}
                    alt={post.heroAlt || post.title}
                    className="w-full h-48 object-cover"
                    loading="lazy"
                  />
                  <div className="p-6">
                    <div className="flex items-center justify-between text-xs text-[#78716C] mb-2">
                      <span className="font-bold text-[#D8350F]">{post.pillarCategory}</span>
                      <span>{post.readTime}</span>
                    </div>
                    <h2 className="font-heading text-xl font-bold text-[#1C1917] mb-2">
                      <a
                        href={`/blog/${post.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/blog/${post.slug}`);
                        }}
                        className="hover:text-[#D8350F] transition-colors"
                      >
                        {post.title}
                      </a>
                    </h2>
                    <p className="text-sm text-[#57534E] line-clamp-3">{post.summary}</p>
                  </div>
                </div>
                <div className="px-6 py-3.5 bg-[#FAF8F5] border-t border-[#EAE5DD] flex justify-between items-center text-xs font-bold">
                  <span className="text-[#0F766E]">Updated {post.updatedDate}</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/blog/${post.slug}`)}
                    className="text-[#FF5A36] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Read Story</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
