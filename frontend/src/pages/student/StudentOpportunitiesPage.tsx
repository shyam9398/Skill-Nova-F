import React, { useState, useEffect, useMemo } from 'react';
import {
  MapPin, Calendar, ExternalLink, Filter, Building, Loader2, AlertCircle
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import type { Opportunity } from '../../types';

const PAGE_SIZE = 9;

export const StudentOpportunitiesPage: React.FC = () => {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [activeType, setActiveType] = useState<'all' | 'internship' | 'hackathon' | 'job' | 'competition' | 'other'>('all');
  const [activeLocation, setActiveLocation] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);

  const loadOpportunities = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      await dataService.syncOpportunitiesFromSupabase();
      const latest = dataService.getOpportunities();
      const nowMs = Date.now();
      const visible = latest.filter((o) => {
        if (o.is_active === false) return false;
        if (o.deadline) {
          const parsed = new Date(`${o.deadline}T23:59:59`).getTime();
          if (!isNaN(parsed) && parsed < nowMs) return false;
        }
        return true;
      });
      setOpportunities(visible);
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to load opportunities right now.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadOpportunities();
    const unsub = dataService.subscribe(() => {
      const latest = dataService.getOpportunities();
      const nowMs = Date.now();
      setOpportunities(
        latest.filter((o) => {
          if (o.is_active === false) return false;
          if (o.deadline) {
            const parsed = new Date(`${o.deadline}T23:59:59`).getTime();
            if (!isNaN(parsed) && parsed < nowMs) return false;
          }
          return true;
        })
      );
    });
    return unsub;
  }, []);

  const availableLocations = useMemo(() => {
    const locs = new Set<string>();
    opportunities.forEach((o) => {
      const loc = (o.location || '').trim();
      if (loc) locs.add(loc);
    });
    return Array.from(locs).sort((a, b) => a.localeCompare(b));
  }, [opportunities]);

  const knownTypes = new Set(['internship', 'hackathon', 'job', 'competition']);
  const filtered = useMemo(() => {
    return opportunities.filter((o) => {
      const oppType = (o.category || o.type || 'internship').toLowerCase();
      const typeMatch =
        activeType === 'all'
          ? true
          : activeType === 'other'
          ? !knownTypes.has(oppType)
          : oppType === activeType;
      const locMatch =
        activeLocation === 'all' ||
        (o.location || '').trim().toLowerCase() === activeLocation.toLowerCase();
      return typeMatch && locMatch;
    });
  }, [opportunities, activeType, activeLocation]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeType, activeLocation]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Opportunities Heading + Dropdown Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DFE9F6] dark:border-white/10">
        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
          Opportunities
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Type / Category Dropdown */}
          <div className="relative flex items-center">
            <Filter className="w-3.5 h-3.5 text-[#176BFF] dark:text-[#00E5FF] absolute left-3 pointer-events-none" />
            <select
              aria-label="Filter by opportunity type"
              value={activeType}
              onChange={(e) => setActiveType(e.target.value as any)}
              className="pl-8 pr-4 py-2 rounded-xl bg-white dark:bg-[#0D1833] border border-[#DFE9F6] dark:border-white/15 text-xs font-bold text-slate-800 dark:text-white focus:outline-hidden focus:border-[#176BFF] transition shadow-xs cursor-pointer"
            >
              <option value="all">All Opportunities</option>
              <option value="internship">Internships</option>
              <option value="hackathon">Hackathons</option>
              <option value="job">Full-Time Jobs</option>
              <option value="competition">Competitions</option>
              <option value="other">Other</option>
            </select>
          </div>

          {/* Location Dropdown */}
          <div className="relative flex items-center">
            <MapPin className="w-3.5 h-3.5 text-[#176BFF] dark:text-[#00E5FF] absolute left-3 pointer-events-none" />
            <select
              aria-label="Filter by location"
              value={activeLocation}
              onChange={(e) => setActiveLocation(e.target.value)}
              className="pl-8 pr-4 py-2 rounded-xl bg-white dark:bg-[#0D1833] border border-[#DFE9F6] dark:border-white/15 text-xs font-bold text-slate-800 dark:text-white focus:outline-hidden focus:border-[#176BFF] transition shadow-xs cursor-pointer max-w-[190px]"
            >
              <option value="all">All Locations</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Loading / Error / Grid */}
      {isLoading && opportunities.length === 0 ? (
        <div className="py-12 text-center bg-white dark:bg-[#0D1833] rounded-3xl border border-[#DFE9F6] dark:border-white/10 text-slate-600 dark:text-[#9BAAC2] text-xs flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#176BFF]" />
          <span>Loading opportunities...</span>
        </div>
      ) : fetchError ? (
        <div className="p-6 text-center bg-rose-50 dark:bg-rose-950/30 rounded-3xl border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs space-y-2">
          <AlertCircle className="w-5 h-5 mx-auto" />
          <p>{fetchError}</p>
          <button
            type="button"
            onClick={() => void loadOpportunities()}
            className="px-4 py-1.5 rounded-xl bg-[#176BFF] text-white font-bold text-xs"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {paginated.length === 0 ? (
              <div className="col-span-full py-12 text-center bg-white dark:bg-[#0D1833] rounded-3xl border border-[#DFE9F6] dark:border-white/10 text-slate-600 dark:text-[#73839B] text-xs">
                No active opportunities match the selected criteria.
              </div>
            ) : (
              paginated.map((opp) => {
                const companyDisplay = opp.company || opp.organization || 'Tech Partner';
                const categoryDisplay = opp.category || opp.type || 'Internship';
                const tagsList = opp.tags || opp.required_skills || opp.requiredSkills || ['Python', 'Tech'];
                const stipendDisplay = opp.stipend_or_salary || opp.stipend_salary || opp.stipendOrPrize || 'Competitive / Perks';
                const applyLink = opp.apply_link || opp.apply_url || opp.applyUrl || '#';

                return (
                  <div
                    key={opp.id}
                    className="bg-white dark:bg-[#0D1833] rounded-3xl border border-[#DFE9F6] dark:border-white/10 p-6 space-y-4 shadow-xs hover:shadow-md transition flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-[#EAF3FF] dark:bg-[#080E1C] text-[#176BFF] border border-[#00A3FF]/20 flex items-center justify-center font-black text-sm">
                            {companyDisplay.charAt(0)}
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-1">{opp.title}</h3>
                            <div className="text-xs text-slate-500 dark:text-[#9BAAC2] flex items-center gap-1">
                              <Building className="w-3 h-3" />
                              <span>{companyDisplay}</span>
                            </div>
                          </div>
                        </div>

                        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EAF3FF] dark:bg-[#00A8FF]/20 text-[#176BFF] dark:text-[#00E5FF] font-mono border border-[#00A3FF]/20">
                          {categoryDisplay}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-[#9BAAC2] line-clamp-2 leading-relaxed">
                        {opp.description}
                      </p>

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1.5">
                        {tagsList.map((tag: string) => (
                          <span
                            key={tag}
                            className="text-[10px] px-2 py-0.5 rounded-lg bg-[#F5F9FF] dark:bg-[#080E1C] text-slate-800 dark:text-slate-200 border border-[#DFE9F6] dark:border-white/10 font-medium"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-[#DFE9F6] dark:border-white/10 grid grid-cols-2 gap-2 text-[11px] text-slate-500 dark:text-[#9BAAC2]">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#176BFF]" />
                          <span className="truncate">{opp.location}</span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-slate-900 dark:text-[#77B4FF] font-bold">
                          <span className="truncate">{stipendDisplay}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#DFE9F6] dark:border-white/10 flex items-center justify-between">
                      <div className="text-[10px] text-slate-500 dark:text-[#9BAAC2] flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3" />
                        <span>Deadline: {opp.deadline}</span>
                      </div>

                      <a
                        href={applyLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#176BFF] to-[#00A3FF] text-white text-xs font-bold shadow-xs hover:opacity-95 transition flex items-center gap-1.5"
                      >
                        <span>Apply Now</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500 dark:text-[#9BAAC2]">
                Page {currentPage} of {totalPages} ({filtered.length} opportunities)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#0D1833] border border-[#DFE9F6] dark:border-white/15 text-xs font-bold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#0D1833] border border-[#DFE9F6] dark:border-white/15 text-xs font-bold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default StudentOpportunitiesPage;
