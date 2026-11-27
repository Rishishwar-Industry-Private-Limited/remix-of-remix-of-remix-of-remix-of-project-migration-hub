export type CapHolder = { holder_name: string; holder_type: 'founder' | 'team' | 'esop' | 'investor' | 'other'; shares: number };

export function capTableSummary(holders: CapHolder[], preMoney: number, investment: number) {
  const totalShares = holders.reduce((sum, holder) => sum + Number(holder.shares || 0), 0);
  if (!holders.length || totalShares <= 0) throw new Error('Add at least one shareholder with positive shares.');
  if (holders.some(holder => !holder.holder_name.trim() || holder.shares <= 0)) throw new Error('Every shareholder needs a name and positive shares.');
  if (preMoney < 0 || investment < 0) throw new Error('Valuation and investment cannot be negative.');
  const postMoney = preMoney + investment;
  const investorPercent = postMoney > 0 ? investment / postMoney * 100 : 0;
  const dilutionFactor = postMoney > 0 ? preMoney / postMoney : 1;
  return {
    totalShares, postMoney, investorPercent,
    holders: holders.map(holder => ({ ...holder, currentPercent: holder.shares / totalShares * 100, dilutedPercent: holder.shares / totalShares * 100 * dilutionFactor })),
  };
}

export function fundingValuation(fundingRequired: number, equityPercent: number) {
  if (!(fundingRequired > 0) || !(equityPercent > 0) || equityPercent >= 100) return null;
  const postMoney = fundingRequired * 100 / equityPercent;
  return { postMoney, preMoney: postMoney - fundingRequired };
}
