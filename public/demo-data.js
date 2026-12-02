export function buildSampleCareerData() {
  const sources = [
    { id: 'src-fulltime', name: 'NexaSoft (Full-Time)', color: '#10b981', defaultCategory: 'Salary', note: 'Software Engineer role' },
    { id: 'src-freelance', name: 'Direct Freelance', color: '#6366f1', defaultCategory: 'Freelance', note: 'Web apps & landing pages' },
    { id: 'src-upwork', name: 'Upwork Global', color: '#06b6d4', defaultCategory: 'Freelance', note: 'International USD contracts' },
    { id: 'src-consulting', name: 'Tech Advisory', color: '#f59e0b', defaultCategory: 'Consulting', note: 'Architecture reviews & mentoring' },
    { id: 'src-sideproject', name: 'Indie Micro-SaaS', color: '#ec4899', defaultCategory: 'Product', note: 'Template & tool sales' }
  ];

  const entries = [];
  let seq = 1;
  const add = (data) => {
    entries.push({
      id: `demo-${seq++}`,
      createdAt: '2026-01-01T00:00:00.000Z',
      rateBaseCurrency: 'INR',
      ...data
    });
  };

  // 2024 monthly salary (Jan - Dec)
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    add({
      title: 'Monthly Salary — Junior Engineer',
      sourceId: 'src-fulltime',
      category: 'Salary',
      grossAmount: 65000,
      deductions: 4500,
      currency: 'INR',
      rateToBase: 1,
      date: `2024-${mm}-28`,
      status: 'received',
      client: 'NexaSoft Pvt Ltd',
      tags: ['payroll', '2024'],
      notes: ''
    });
  }

  // 2024 freelance & bonus
  add({
    title: 'E-Commerce Storefront Build',
    sourceId: 'src-freelance',
    category: 'Freelance',
    grossAmount: 85000,
    deductions: 0,
    currency: 'INR',
    rateToBase: 1,
    date: '2024-05-14',
    status: 'received',
    client: 'Kala Craft Studio',
    tags: ['nextjs', 'store'],
    notes: 'Full custom storefront + checkout integration'
  });

  add({
    title: 'SaaS Landing Page & Dashboard UI',
    sourceId: 'src-upwork',
    category: 'Freelance',
    grossAmount: 1200,
    deductions: 120,
    currency: 'USD',
    rateToBase: 83.5,
    date: '2024-09-19',
    status: 'received',
    client: 'CloudPulse US',
    tags: ['ui', 'usd'],
    notes: '10% platform fee deducted'
  });

  add({
    title: 'Annual Performance Bonus',
    sourceId: 'src-fulltime',
    category: 'Bonus',
    grossAmount: 90000,
    deductions: 12000,
    currency: 'INR',
    rateToBase: 1,
    date: '2024-12-20',
    status: 'received',
    client: 'NexaSoft Pvt Ltd',
    tags: ['bonus'],
    notes: ''
  });

  // 2025 promoted salary (Jan - Dec)
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    add({
      title: 'Monthly Salary — Software Engineer II',
      sourceId: 'src-fulltime',
      category: 'Salary',
      grossAmount: 88000,
      deductions: 8200,
      currency: 'INR',
      rateToBase: 1,
      date: `2025-${mm}-28`,
      status: 'received',
      client: 'NexaSoft Pvt Ltd',
      tags: ['payroll', '2025'],
      notes: ''
    });
  }

  add({
    title: 'API Performance Audit & Caching Consulting',
    sourceId: 'src-consulting',
    category: 'Consulting',
    grossAmount: 950,
    deductions: 0,
    currency: 'USD',
    rateToBase: 84.2,
    date: '2025-03-11',
    status: 'received',
    client: 'FinGrid Labs',
    tags: ['backend', 'audit'],
    notes: '12 hours advisory'
  });

  add({
    title: 'Notion + React Starter Kit Sales (Q2)',
    sourceId: 'src-sideproject',
    category: 'Product',
    grossAmount: 640,
    deductions: 45,
    currency: 'USD',
    rateToBase: 84.5,
    date: '2025-06-30',
    status: 'received',
    client: 'LemonSqueezy Payout',
    tags: ['product', 'passive'],
    notes: '32 licenses sold'
  });

  add({
    title: 'B2B CRM Custom Portal',
    sourceId: 'src-freelance',
    category: 'Freelance',
    grossAmount: 165000,
    deductions: 0,
    currency: 'INR',
    rateToBase: 1,
    date: '2025-08-22',
    status: 'received',
    client: 'Verve Logistics',
    tags: ['crm', 'fullstack'],
    notes: '2-month milestone project'
  });

  add({
    title: 'Mobile App Backend Refactor',
    sourceId: 'src-upwork',
    category: 'Freelance',
    grossAmount: 2100,
    deductions: 210,
    currency: 'USD',
    rateToBase: 84.8,
    date: '2025-11-05',
    status: 'received',
    client: 'FitTrack Co',
    tags: ['node', 'postgres'],
    notes: ''
  });

  // 2026 Jan - Nov
  for (let m = 1; m <= 11; m++) {
    const mm = String(m).padStart(2, '0');
    add({
      title: 'Monthly Salary — Senior Engineer',
      sourceId: 'src-fulltime',
      category: 'Salary',
      grossAmount: 112000,
      deductions: 14500,
      currency: 'INR',
      rateToBase: 1,
      date: `2026-${mm}-28`,
      status: m === 11 ? 'pending' : 'received',
      client: 'NexaSoft Pvt Ltd',
      tags: ['payroll', '2026'],
      notes: m === 11 ? 'November payroll scheduled' : ''
    });
  }

  add({
    title: 'AI Workflow Automation Retainer',
    sourceId: 'src-consulting',
    category: 'Consulting',
    grossAmount: 1800,
    deductions: 0,
    currency: 'USD',
    rateToBase: 84.5,
    date: '2026-04-18',
    status: 'received',
    client: 'NorthStar Ops',
    tags: ['ai', 'retainer'],
    notes: ''
  });

  add({
    title: 'SaaS Analytics Widget Sales (2026)',
    sourceId: 'src-sideproject',
    category: 'Product',
    grossAmount: 1150,
    deductions: 80,
    currency: 'USD',
    rateToBase: 84.5,
    date: '2026-09-30',
    status: 'received',
    client: 'Stripe / Gumroad',
    tags: ['product'],
    notes: ''
  });

  add({
    title: 'Custom Inventory & Billing App',
    sourceId: 'src-freelance',
    category: 'Freelance',
    grossAmount: 140000,
    deductions: 0,
    currency: 'INR',
    rateToBase: 1,
    date: '2026-11-18',
    status: 'pending',
    client: 'Apex Distributors',
    tags: ['invoice-sent'],
    notes: 'Final milestone invoice sent'
  });

  return { sources, entries };
}
