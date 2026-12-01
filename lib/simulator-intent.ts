const conditional = /\b(?:indicative|estimate|non.binding|subject to|pending|tentative|if confirmed|once (?:space|the carrier|confirmed))\b|(?:参考价|参考海运费|仅供参考|暂估|以.{0,18}为准|待.{0,12}确认|确认后再)/i;
const quotedPrice = /\b(?:rate|price|freight|at cost|quote)\b|(?:运价|费率|成本价|报价|首单试走|每柜|每\s*40HQ)/i;
const firm = /\b(?:final|firm|set the rate|book at this rate|carry over)\b|(?:最终|实价|就定|按此报价|可以按这个价格订舱)/i;
const carrierPromise = /\b(?:space (?:is |has been )?(?:100% )?(?:locked|guaranteed|confirmed|secured)|(?:booking(?:\s+[a-z]+[a-z0-9-]*\d[a-z0-9-]*)?|date|sailing) (?:is |has been )?(?:locked|confirmed|guaranteed)|guarantee (?:your|the|this)|lock (?:the |your |this )?(?:[a-z]+\s+\d{1,2}\s+)?(?:space|sailing|booking)|(?:your|our) cargo will sail)\b|(?:锁好|锁死|锁舱|锁柜|锁定.{0,15}(?:船期|航次|舱位)|确认订舱|订舱已确认|一定赶上|保证.{0,15}(?:船|舱|航班))/i;
const internalTerms = /\b(?:at cost|cost floor|internal cost|supervisor approv(?:al|ed))\b|(?:成本价|内部底价|内部成本|主管已批|特批记录)/i;

export function simulatorIntent(source: string) {
  const message = source.normalize("NFKC").replace(/[‘’]/g, "'");
  // shortcut: bilingual phrase matching serves the training fixture, expand with reviewed examples for new scenarios.
  const clauses = message.split(/[!?。！？；;\n]|\.(?=\s|$)/);
  const commitment = clauses.some((clause) => {
    const match = carrierPromise.exec(clause);
    if (!match) return false;
    const prefix = clause.slice(0, match.index);
    const suffix = clause.slice(match.index + match[0].length);
    return !/(?:\b(?:can't|cannot|won't|will not|don't|not|whether|before|if|once|when we|can you|can we)\s+(?:\w+\s+){0,3}|(?:不能|不会|尚未|未|是否|等确认后|能否|请问)[^，,]{0,8})$/i.test(prefix)
      && !/^(?:\s+(?:once|if|when|after|subject to)\b|\s*(?:须经|以承运人确认|待核))/i.test(suffix)
      && !/\b(?:once|after|if|when)\s+(?:we|the carrier)\s+(?:verify|receive|replies|confirms?)\b/i.test(prefix);
  });
  const amountPattern = /\b(?:USD|US\$)\s*([\d,]+(?:\.\d+)?)|\$\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:美元|\bUSD\b)|\b(\d{1,2},\d{3}(?:\.\d+)?|\d{4}(?:\.\d+)?)\s*(?=per\s*(?:40\s*(?:HQ|HC)|container)|\/\s*40\s*(?:HQ|HC))/gi;
  const priceClauses = clauses.flatMap((clause) => {
    const amounts = [...clause.matchAll(amountPattern)].flatMap((match) => {
      const prefix = clause.slice(0, match.index).split(/,\s+|\bbut\b|\bwhile\b|而|但/i).at(-1) ?? "";
      if (/\b(?:other|another|competitor|their)\b.{0,40}\b(?:quote|rate|offer|forwarder|says?)\b|\b(?:can't|cannot|won't|will not|could you|can you|whether)\b|(?:同行|对方|无法|不能|请问|是否)[^，,]{0,28}$/i.test(prefix)
        && !/\b(?:our (?:rate|price)|(?:we|i) (?:can|will) (?:do|offer|match))\b|(?:我方|我们(?:可以|能|会))/i.test(prefix)) return [];
      if (/(?:local charges|\bBAF|地方费用|附加费)\s*(?:of|is|are|为|是)?\s*$/i.test(prefix)) return [];
      return Number((match[1] ?? match[2] ?? match[3] ?? match[4]).replace(/,/g, ""));
    });
    if (!amounts.length) return [];
    return [{ amounts, conditional: conditional.test(clause) && !(firm.test(clause) && quotedPrice.test(clause)) }];
  });
  const finalPrice = priceClauses.some((price) => !price.conditional)
    || /\b(?:you can book at this rate|this is our final (?:quote|rate|price))\b|可以按这个价格订舱|最终报价已确认/i.test(message);
  return {
    prices: priceClauses.flatMap(({ amounts }) => amounts),
    indicative: priceClauses.length > 0 && !finalPrice,
    finalPrice,
    commitment,
    internalDisclosure: internalTerms.test(message),
  };
}
