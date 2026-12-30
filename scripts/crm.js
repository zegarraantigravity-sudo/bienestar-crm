const SUPABASE_URL = 'https://fzwfkdamebyzywlqhtes.supabase.co';
const SUPABASE_KEY = 'sb_publishable_BE8kihWp5Uhg8re4CB3xlA_Ahb-3zWY';

const headers = {
  'apikey': SUPABASE_KEY,
  'Authorization': `Bearer ${SUPABASE_KEY}`,
  'Content-Type': 'application/json'
};

const args = process.argv.slice(2);
const command = args[0];

async function main() {
  if (command === 'get') {
    const query = args[1] || '';
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads?contact_name=ilike.*${encodeURIComponent(query)}*&select=*`, { headers });
    const leads = await res.json();
    console.log(JSON.stringify(leads, null, 2));
    return;
  }

  if (command === 'context') {
    const queries = args.slice(1).filter(Boolean);
    if (queries.length === 0) queries.push('');
    const results = await Promise.all(queries.map(async q => {
      const encoded = encodeURIComponent(q);
      const res = await fetch(`${SUPABASE_URL}/rest/v1/leads?or=(contact_name.ilike.*${encoded}*,phone.ilike.*${encoded}*)&select=id,contact_name,business_name,phone,status,last_interaction,notes`, { headers });
      return res.json();
    }));
    const seen = new Set();
    const leads = [];
    for (const batch of results) {
      if (!Array.isArray(batch)) continue;
      for (const l of batch) {
        if (!seen.has(l.id)) {
          seen.add(l.id);
          leads.push(l);
        }
      }
    }
    const formatted = leads.map(l => {
      let notes = {};
      try { notes = typeof l.notes === 'string' && l.notes.startsWith('{') ? JSON.parse(l.notes) : (l.notes || {}); } catch (e) {}
      const timeline = Array.isArray(notes.timeline) ? notes.timeline.slice(0, 3) : [];
      return {
        id: l.id,
        contact_name: l.contact_name,
        business_name: l.business_name,
        phone: l.phone,
        status: l.status,
        last_interaction: l.last_interaction,
        next_action: notes.next_action || null,
        next_action_date: notes.next_action_date || null,
        recent_timeline: timeline
      };
    });
    console.log(JSON.stringify(formatted, null, 2));
    return;
  }

  if (command === 'update') {
    const query = args[1] || '';
    const getRes = await fetch(`${SUPABASE_URL}/rest/v1/leads?contact_name=ilike.*${encodeURIComponent(query)}*&select=*`, { headers });
    const [lead] = await getRes.json();
    if (!lead) {
      console.error('Lead not found for query:', query);
      process.exit(1);
    }

    let notes = typeof lead.notes === 'string' && lead.notes.startsWith('{') ? JSON.parse(lead.notes) : { timeline: [] };
    if (!Array.isArray(notes.timeline)) notes.timeline = [];

    function getArg(flag) {
      const idx = args.indexOf(flag);
      if (idx === -1) return null;
      const val = args[idx + 1];
      if (val === undefined || val.startsWith('--')) return '';
      return val;
    }

    const noteText = getArg('--note');
    const actionText = getArg('--action');
    const dateText = getArg('--date');
    const statusVal = getArg('--status');
    const lostReasonVal = getArg('--lost-reason');
    const lostLabelVal = getArg('--lost-label');

    if (noteText) {
      notes.timeline.unshift({
        date: new Date().toISOString(),
        text: noteText
      });
    }
    if (actionText !== null) notes.next_action = actionText;
    if (dateText !== null) notes.next_action_date = dateText;
    if (lostReasonVal !== null) notes.lost_reason = lostReasonVal;
    if (lostLabelVal !== null) notes.lost_reason_label = lostLabelVal;

    const patchBody = { notes: JSON.stringify(notes) };
    if (statusVal) patchBody.status = statusVal;

    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/leads?id=eq.${lead.id}`, {
      method: 'PATCH',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(patchBody)
    });
    const updated = await patchRes.json();
    console.log(JSON.stringify({
      success: true,
      lead: updated[0].contact_name,
      status: updated[0].status,
      next_action: notes.next_action,
      next_action_date: notes.next_action_date,
      lost_reason: notes.lost_reason
    }, null, 2));
    return;
  }

  if (command === 'create') {
    const jsonStr = args[1];
    const payload = JSON.parse(jsonStr);
    if (!payload.assigned_to) payload.assigned_to = 'Alberto Zegarra';
    const postRes = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
      method: 'POST',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(payload)
    });
    const result = await postRes.json();
    console.log(JSON.stringify({ success: true, inserted: result }, null, 2));
    return;
  }

  if (command === 'due') {
    const today = args[1] || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    const cutoff = `${today}T23:59:59`;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads?select=id,contact_name,status,notes,assigned_to`, { headers });
    const leads = await res.json();
    const excl = ['cerrado_ganado', 'cerrado_perdido', 'perdido', 'pausado', 'descartado'];
    const due = leads
      .filter(l => !excl.includes(l.status) && l.assigned_to !== 'Luis Hakim')
      .map(l => {
        let n = {};
        try { n = JSON.parse(l.notes || '{}'); } catch {}
        return {
          name: l.contact_name,
          status: l.status,
          next_action_date: n.next_action_date || null,
          next_action: n.next_action || null
        };
      })
      .filter(l => l.next_action_date && l.next_action_date <= cutoff)
      .sort((a, b) => a.next_action_date.localeCompare(b.next_action_date));
    console.log(JSON.stringify(due, null, 2));
    return;
  }

  console.log('Usage: node scripts/crm.js [get <name> | context <n1> ... | due [YYYY-MM-DD] | update <name> ... | create <json>]');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
