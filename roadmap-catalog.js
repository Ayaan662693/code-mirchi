// Original Code Mirchi learning paths. Stable IDs are part of the saved-progress contract.
export const CATALOG_VERSION = 1;
export const RESOURCES = {
  mdn: ['MDN web curriculum', 'https://developer.mozilla.org/en-US/docs/Learn_web_development'],
  html: ['MDN: structuring content', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content'],
  css: ['MDN: CSS layout', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout'],
  js: ['MDN JavaScript guide', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide'],
  a11y: ['W3C accessibility tutorials', 'https://www.w3.org/WAI/tutorials/'],
  git: ['Pro Git book', 'https://git-scm.com/book/en/v2'],
  react: ['React: learn', 'https://react.dev/learn'],
  ts: ['TypeScript handbook', 'https://www.typescriptlang.org/docs/handbook/intro.html'],
  test: ['Playwright introduction', 'https://playwright.dev/docs/intro'],
  node: ['Node.js learning guide', 'https://nodejs.org/learn'],
  http: ['MDN HTTP overview', 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview'],
  sql: ['PostgreSQL tutorial', 'https://www.postgresql.org/docs/current/tutorial.html'],
  security: ['OWASP cheat sheets', 'https://cheatsheetseries.owasp.org/'],
  docker: ['Docker getting started', 'https://docs.docker.com/get-started/'],
  python: ['Python tutorial', 'https://docs.python.org/3/tutorial/'],
  cses: ['CSES problem set', 'https://cses.fi/problemset/'],
  algo: ['MIT introduction to algorithms', 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/'],
  numpy: ['NumPy beginner guide', 'https://numpy.org/doc/stable/user/absolute_beginners.html'],
  pandas: ['pandas getting started', 'https://pandas.pydata.org/docs/getting_started/index.html'],
  ml: ['Google Machine Learning Crash Course', 'https://developers.google.com/machine-learning/crash-course'],
  sklearn: ['scikit-learn getting started', 'https://scikit-learn.org/stable/getting_started.html'],
  torch: ['PyTorch beginner tutorials', 'https://docs.pytorch.org/tutorials/beginner/basics/intro.html'],
  cf: ['Codeforces contest calendar', 'https://codeforces.com/contests'],
  atcoder: ['AtCoder contest calendar', 'https://atcoder.jp/contests/?lang=en'],
  lc: ['LeetCode contests', 'https://leetcode.com/contest/'],
  icpc: ['ICPC regional rules', 'https://icpc.global/regionals/rules'],
  sih: ['Smart India Hackathon official site', 'https://www.sih.gov.in/'],
  github: ['GitHub: contributing to a project', 'https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-a-project'],
  opensource: ['Open Source Guides: how to contribute', 'https://opensource.guide/how-to-contribute/'],
  gsoc: ['Google Summer of Code contributor guide', 'https://google.github.io/gsocguides/student/'],
  outreachy: ['Outreachy applicant guide', 'https://www.outreachy.org/docs/applicant/'],
  lfx: ['LFX Mentorship portal', 'https://mentorship.linuxfoundation.org/'],
  arduino: ['Arduino documentation', 'https://docs.arduino.cc/'],
};
export const resource = key => ({id:key,title:RESOURCES[key][0],url:RESOURCES[key][1],reviewed_at:['icpc','sih'].includes(key)?null:'2026-11-19'});
const n = (id,title,description,exercise,criteria,keys,minutes=120,optional=false,after=null) => ({id,title,description,exercise,criteria,resources:keys.map(resource),minutes,optional,after});
function path(id,title,category,kind,description,prerequisites,nodes){
  let previous=null;
  nodes=nodes.map(node=>{const prerequisites=node.after?[node.after]:previous?[previous]:[];if(!node.optional)previous=node.id;return {...node,prerequisites};});
  return {id,title,category,kind,description,prerequisites,difficulty:kind==='Contest prep'?'Intermediate':'Beginner friendly',version:CATALOG_VERSION,nodes};
}
export const learningPaths = [
  path('frontend','Frontend developer','course','Career','Build accessible interfaces, add real interactions, and publish a tested web application.','No coding experience needed. Start with a browser and a code editor.',[
    n('web','How the web works','Understand the browser, server, URL, request, and response before building a page.','Trace what happens when you open a website. Inspect a request in browser DevTools.','Explain HTTP status, a domain, and a request/response in your own words.',['http','mdn'],60),
    n('html','Semantic HTML','Give content meaningful structure with headings, landmarks, links, images, and forms.','Create a student profile page with a labelled contact form.','Use one main heading, meaningful sections, image alternatives, and associated form labels.',['html','a11y']),
    n('css','Responsive CSS','Learn the box model, layout, spacing, Flexbox, and Grid. Design for narrow screens first.','Style the profile page and build a card grid that adapts to screen width.','The page works at 360px and desktop widths without horizontal page scrolling.',['css'],180),
    n('javascript','JavaScript foundations','Use values, functions, arrays, objects, and modules to transform data.','Build a study-session calculator with validation and a list of sessions.','Handle empty inputs and calculate totals without copying a solution.',['js'],240),
    n('dom','DOM and async data','Connect events to interface changes and fetch data with loading and error states.','Build a searchable list from a JSON API or local fixture.','Show loading, empty, success, and failure states; cancel stale requests.',['mdn','js'],180),
    n('git','Git and collaboration','Keep changes understandable with small commits, branches, and pull requests.','Put your app in a repository with setup steps and a feature branch.','Recreate the project from the README and explain your latest diff.',['git'],90),
    n('react','React fundamentals','Model UI as components and understand props, state, effects, and controlled forms.','Rebuild the study tracker in React, separating data and UI responsibilities.','State updates predictably; forms have labels; lists use stable keys.',['react'],240),
    n('typescript','TypeScript','Describe data shapes and catch incorrect assumptions before running your app.','Type the tracker data, API response, and component props.','The app type-checks without using any to hide errors.',['ts'],120,true,'react'),
    n('quality','Accessibility and testing','Make core flows usable with a keyboard and verify behavior with browser tests.','Test adding a session, filtering it, and handling a failed request.','Core tasks work by keyboard; tests exercise real behavior and error handling.',['a11y','test'],180),
    n('ship','Portfolio project and deployment','Deliver a small app with a clear purpose, documentation, and a repeatable deployment.','Publish your study tracker and write a case study with screenshots and tradeoffs.','The live URL works on mobile; no secrets are committed; README includes setup and known limits.',['mdn','git'],240),
  ]),
  path('backend','Backend developer','course','Career','Build APIs that validate requests, protect private data, and keep working when something fails.','Basic JavaScript or another programming language.',[
    n('http','HTTP and API design','Understand methods, status codes, JSON, and the boundary between client and server.','Design endpoints for a private student notes service.','Specify request fields, success responses, and failure responses.',['http'],90),
    n('runtime','Server runtime','Learn Node modules, asynchronous work, environment variables, and error handling.','Create a small server with a health endpoint and structured errors.','Explain asynchronous I/O and start the server from documented instructions.',['node'],180),
    n('validation','Input validation','Treat every request as untrusted; define allowed fields, types, and limits.','Add create and edit endpoints for notes with validation.','Reject invalid JSON, missing titles, oversized input, and unsupported fields.',['node','security']),
    n('database','Relational data and SQL','Model data with constraints, indexes, joins, and transactions.','Persist notes and owners in PostgreSQL; write a migration.','Explain primary/foreign keys and roll back a failed multi-step update.',['sql'],240),
    n('auth','Authentication and authorization','Distinguish identity from permission. Protect sessions and check ownership on every private operation.','Add account sessions and owner-only access to notes.','One test account cannot read, edit, or delete another account’s notes.',['security'],240),
    n('tests','Integration tests','Test the API through requests against an isolated database.','Cover login, validation, ownership, and update persistence.','Tests can run repeatedly without touching live user data.',['node','test'],180),
    n('cache','Caching and background work','Understand invalidation, retries, and duplicate-safe jobs.','Design a cache policy and an idempotent reminder job.','Explain when cached data becomes stale and how duplicate jobs are handled.',['http','node'],120,true,'tests'),
    n('operations','Deploy and observe','Use environment configuration, health checks, logs, backups, and recovery procedures.','Deploy the notes API with a documented backup and restore exercise.','A new machine can run the service; logs omit secrets; you can restore a test backup.',['docker','security'],240),
  ]),
  path('dsa','Data structures & algorithms','course','Skill','Learn to reason about correctness and complexity, then practice patterns through small problems.','Comfort with loops, functions, and one programming language.',[
    n('complexity','Complexity and invariants','Compare time and space costs and explain why a solution works.','Analyze linear, nested-loop, and binary-search examples.','Explain worst-case complexity and a loop invariant for each example.',['algo'],90),
    n('arrays','Arrays, strings, and hashing','Use contiguous data, frequency maps, sets, and index-based reasoning.','Solve five array or string problems and compare two solutions.','Handle empty input, duplicates, and boundary indices.',['cses','algo'],180),
    n('search','Sorting and binary search','Understand sorting choices and binary search over values or a monotonic answer.','Implement binary search and solve three related problems.','Justify the search invariant and test absent targets and one-item arrays.',['algo','cses'],180),
    n('patterns','Two pointers and prefix sums','Recognize when maintaining a window or precomputed total avoids repeated work.','Solve a range sum, pair sum, and sliding-window problem.','Explain which property allows your window or pointers to move.',['cses'],180),
    n('structures','Stacks, queues, and linked lists','Choose an interface suited to order of processing and memory constraints.','Implement a queue and solve a matching-parentheses problem.','Test empty operations and explain the complexity of each operation.',['algo'],180),
    n('trees','Trees and graph traversal','Model relationships with adjacency lists and use BFS or DFS deliberately.','Traverse a tree and find connected components in a graph.','Handle disconnected graphs and cycles without infinite traversal.',['algo','cses'],240),
    n('greedy','Greedy reasoning','Make a local choice only when you can justify that it preserves an optimal answer.','Solve interval scheduling and write an exchange argument.','Explain a counterexample to an incorrect greedy strategy.',['algo','cses'],120),
    n('dp','Dynamic programming','Define state, transitions, base cases, and evaluation order.','Solve coin combinations and longest increasing subsequence.','Derive the recurrence and test it against brute force on small inputs.',['algo','cses'],240),
    n('advanced','Range queries','Explore prefix structures, Fenwick trees, or segment trees once fundamentals are comfortable.','Implement point updates and range sum queries.','Compare answers with a naive array on randomized small cases.',['cses'],180,true,'dp'),
    n('review','Timed practice and explanation','Practice communicating your reasoning, not just producing accepted code.','Complete a mock interview and revisit three previously missed problems.','Explain correctness, costs, and edge cases without relying on an editorial.',['cses'],120),
  ]),
  path('ai-ml','AI & machine learning','course','Career','Build a reproducible ML project from data preparation through honest evaluation.','Basic programming; willingness to learn algebra, statistics, and probability.',[
    n('python','Python foundations','Use functions, collections, environments, and files for repeatable experiments.','Write a command-line CSV summary tool.','A fresh environment can run it; malformed rows are handled clearly.',['python'],180),
    n('math','Math for models','Understand vectors, matrices, probability, averages, variance, and derivatives at an intuitive level.','Calculate summary statistics and implement a small gradient-descent example.','Explain the loss, update direction, and effect of learning rate.',['ml','numpy'],240),
    n('data','Explore and prepare data','Inspect types, missing data, outliers, and collection limits before fitting a model.','Create a notebook documenting a public dataset and cleaning choices.','Document provenance, missing values, and limitations without exposing personal data.',['pandas','numpy'],180),
    n('baseline','A simple supervised baseline','Start with an interpretable model and a clearly defined target.','Train a regression or classification baseline with a reproducible pipeline.','Compare it with a naive baseline using a fixed train/test split.',['sklearn','ml'],180),
    n('evaluation','Evaluation and leakage','Choose metrics that match the task and keep test data separate from model decisions.','Compare precision/recall or regression errors and inspect failure cases.','Explain leakage, class imbalance, and what your metric does not establish.',['ml','sklearn'],180),
    n('tuning','Improve systematically','Use cross-validation, feature processing, and controlled experiments.','Compare two models with the same evaluation procedure.','Record settings and seeds; choose the model without repeatedly tuning on the test set.',['sklearn'],180),
    n('neural','Neural network foundations','Understand tensors, training loops, and overfitting before adding complexity.','Train a small network and plot train/validation loss.','Explain each training-loop step and diagnose a simple overfit.',['torch'],240,true,'tuning'),
    n('delivery','Deliver a responsible ML demo','Package preprocessing with the model and describe where it can fail.','Publish a reproducible demo with a model card and evaluation report.','Validate input; document intended use, data limits, metrics, and reproducibility.',['ml','sklearn'],240),
  ]),
  path('competitive-programming','Competitive programming','competitive','Coding contests','Build a steady practice habit, enter suitable rounds, and learn from every contest.','Basic programming in a language accepted by your chosen platform.',[
    n('setup','Language and judge basics','Learn input/output, integer limits, standard collections, and verdict meanings.','Submit three introductory CSES problems.','Explain accepted, wrong answer, runtime error, and time-limit verdicts.',['cses'],90),
    n('fundamentals','Core problem-solving patterns','Practice complexity, sorting, hashing, prefix sums, and binary search.','Solve a small mixed set and keep a mistake log.','Explain the approach and complexity of five solved problems.',['algo','cses'],240),
    n('first-round','Your first timed round','Choose an appropriate beginner round and read its rules before entering.','Attempt an AtCoder Beginner or suitable Codeforces round.','Record attempted problems and time spent without using prohibited help.',['atcoder','cf'],120),
    n('upsolve','Upsolve and reflect','Turn an unsolved problem into a learning exercise after the contest.','Study one editorial, implement the idea, then solve it again later unaided.','Describe the missing insight and a counterexample to your first attempt.',['cf','atcoder'],120),
    n('graphs-dp','Graphs and dynamic programming','Build reliable traversal, shortest-path, and basic DP templates through understanding.','Solve a graph traversal, shortest-path, and DP problem.','Test small cases and explain every state or relaxation.',['cses','algo'],240),
    n('leetcode','Interview-style contests','Practice communicating a solution while building speed on familiar patterns.','Attempt a LeetCode contest or a timed practice set.','Review edge cases and write an explanation for one missed problem.',['lc'],120,true,'graphs-dp'),
    n('routine','A sustainable practice cycle','Balance new topics, timed practice, upsolving, and rest.','Keep a two-week practice log and choose the next weak topic.','Show what changed in your reasoning; use rating as one signal, not the only goal.',['cses','cf'],120),
  ]),
  path('icpc','ICPC team preparation','competitive','Contest prep','Prepare a team workflow, algorithm foundations, and contest-day discipline.','Basic DSA and timed individual practice. Check current regional eligibility before registering.',[
    n('rules','Rules and team readiness','Review regional eligibility, registration, and local contest procedures.','Read official rules with your teammates and contact your regional organizer for unresolved questions.','Record the applicable official rules and registration dates for your region.',['icpc'],60),
    n('roles','Team workflow','Coordinate problem reading, solution discussion, coding, and testing on shared equipment.','Run a short practice with rotating roles.','Agree how to prioritize problems, share the keyboard, and flag blocked attempts.',['icpc'],90),
    n('core','Reliable core algorithms','Practice search, greedy, graphs, shortest paths, and DP as a team.','Each teammate explains two solutions and reviews another teammate’s implementation.','Maintain tested code snippets that everyone can explain.',['cses','algo'],240),
    n('simulation','Contest simulation','Practice under the timing and equipment constraints of your target contest.','Run a past-problem simulation and log decisions and submission outcomes.','Review communication mistakes, debugging time, and problem selection.',['icpc','cses'],300),
    n('advanced','Targeted advanced topics','Choose number theory, geometry, or range queries based on practice results.','Study one weak area and solve three problems as a team.','Explain the algorithm assumptions and numerical edge cases.',['algo','cses'],180,true,'simulation'),
    n('review','Readiness review','Repeat simulations, upsolve missed tasks, and verify travel or online arrangements.','Write a concise team checklist and a final practice retrospective.','All teammates understand the rules, equipment limits, and next practice priorities.',['icpc'],120),
  ]),
  path('open-source','Open-source contributor','competitive','Open source','Go from reading a repository to making a small, useful, well-tested contribution.','Basic coding in the project’s language. Documentation contributions are also valuable.',[
    n('git','Git collaboration basics','Learn branches, forks, commits, and how to keep a patch focused.','Create a practice fork and pull request in your own repository.','Explain the diff and undo an unintended local change safely.',['git','github'],120),
    n('choose','Choose a healthy project','Look for clear contribution instructions, recent maintainer activity, and respectful discussions.','Compare two repositories and pick one you can run locally.','Identify its contribution guide, code of conduct, issue tracker, and license.',['opensource','github'],90),
    n('setup','Reproduce the project locally','Follow setup instructions and learn the test and development workflow.','Run existing tests and reproduce a documented issue or documentation gap.','Record repeatable setup and a minimal reproduction before changing code.',['github'],180),
    n('communicate','Discuss a small contribution','Read prior discussion and coordinate scope with maintainers without spamming issues.','Write a concise issue comment describing evidence and a proposed change.','The scope is clear, appropriate, and consistent with contribution rules.',['opensource'],60),
    n('patch','Build and test a focused patch','Change the smallest useful surface and include relevant tests or documentation.','Submit a pull request explaining the problem, change, and validation.','The diff contains no unrelated changes; applicable project checks pass.',['github','git'],240),
    n('review','Respond to review','Treat feedback as collaboration and keep the discussion clear.','Address review comments or explain a tradeoff respectfully.','Document the outcome; a contribution remains useful experience even if it is not merged.',['opensource'],120),
    n('sustain','Keep contributing sustainably','Build project understanding through follow-up fixes, reviews, and documentation.','Plan a second contribution based on maintainer priorities.','Maintain a short contribution log with links and lessons learned.',['opensource'],90),
  ]),
  path('mentorship','Open-source mentorship preparation','competitive','Open source','Prepare contributions and a realistic proposal for GSoC, Outreachy, or LFX. These are programs, not coding contests.','Basic Git skills and at least one experience working with an open-source repository.',[
    n('eligibility','Choose a program and check eligibility','Read the current official requirements, timeline, time commitment, and project list.','Compare relevant programs and record only dates published by the organizers.','Confirm your eligibility and availability directly against official guidance.',['gsoc','outreachy','lfx'],60),
    n('project','Understand a project','Read its roadmap, recent issues, architecture, and contribution instructions.','Set up the project and write a short problem statement in your own words.','Explain the users, current behavior, and proposed improvement.',['github','gsoc'],180),
    n('contribute','Make useful early contributions','Start small and learn how the community reviews changes.','Submit a focused fix, test, or documentation improvement.','Follow the project’s workflow and keep a record of discussion and feedback.',['opensource','github'],240),
    n('proposal','Write an achievable proposal','Describe scope, milestones, testing, risks, and communication plans.','Draft a proposal with deliverables and room for debugging or review.','Each milestone has an observable outcome; assumptions and exclusions are explicit.',['gsoc','outreachy'],180),
    n('feedback','Seek feedback and revise','Use the communication channels and submission process specified by the program.','Ask a focused question and revise the proposal based on feedback.','Respect deadlines and never treat mentor discussion as a selection guarantee.',['gsoc','lfx'],90),
    n('submit','Submit and keep learning','Verify the current application checklist and continue contributing regardless of selection.','Complete the official submission process and save a personal copy.','Confirm submission through the official portal; keep a sustainable contribution plan.',['gsoc','outreachy','lfx'],60),
  ]),
  path('innovation','Innovation & SIH preparation','competitive','Contest prep','Turn a problem statement into a useful prototype and an evidence-backed demonstration.','A small team with complementary skills. Follow your institute’s current selection process.',[
    n('brief','Understand the problem','Separate the target user’s need from assumptions about the solution.','Read a current official problem statement and list constraints and unanswered questions.','Explain who benefits, what exists today, and how success could be assessed.',['sih'],90),
    n('validate','Validate the approach','Research comparable solutions and gather appropriate, consent-based user feedback.','Write a short problem validation note with sources and limitations.','Clearly distinguish evidence from assumptions and avoid collecting unnecessary personal data.',['sih'],120),
    n('prototype','Build a narrow prototype','Choose a single core flow that demonstrates the proposed value.','Implement the flow and prepare realistic sample data.','The prototype can be demonstrated repeatedly, with failure states understood.',['mdn','github'],300),
    n('test','Test the core flow','Check usability, robustness, privacy, and practical constraints.','Run a small test and fix the most consequential failures.','Record limitations and measurements honestly.',['test','a11y'],120),
    n('pitch','Explain and demonstrate','Tell a clear story: problem, evidence, solution, implementation, results, and next steps.','Rehearse a short demo with a backup recording and technical questions.','Every claimed feature works or is explicitly marked as planned.',['sih'],120),
  ]),
];

function degreeResources(text){
  const t=text.toLowerCase(),keys=new Set(['git']);
  if(/python|data|machine|neural|ai|ml/.test(t))keys.add(/machine|neural|ai|ml/.test(t)?'ml':'python');
  if(/web|html|css|javascript|frontend/.test(t))keys.add('mdn');
  if(/algorithm|dsa|programming|c\+\+|complexity/.test(t))keys.add('algo');
  if(/database|sql/.test(t))keys.add('sql');
  if(/embed|iot|circuit|microcontroller|hardware/.test(t))keys.add('arduino');
  if(/cloud|deploy|container/.test(t))keys.add('docker');
  if(/security|auth/.test(t))keys.add('security');
  return [...keys].slice(0,3).map(resource);
}
export function degreePath(data){
  if(!data?.degree||!data.semesters?.length)return null;
  let previous=null;
  return {id:`degree-${data.degree.id}`,degreeId:data.degree.id,title:data.degree.name,category:'course',kind:'Degree',difficulty:'Semester guide',version:1,
    description:data.degree.description||data.degree.full_title,prerequisites:'A flexible companion to your university syllabus. Follow your institution’s actual duration and requirements; later semesters can be treated as an optional extension.',
    nodes:data.semesters.flatMap(sem=>sem.tasks.map(task=>{const node={id:task.id,legacyTaskId:task.id,title:task.text,group:`Semester ${sem.semester_number}`,semester:sem.semester_number,
      description:`${sem.title}. Academic foundation: ${sem.academic_core} Industry practice: ${sem.industry_prep}`,
      exercise:task.text,criteria:`Keep evidence of this task (notes, code, or a demonstration) and explain what you learned. Semester milestone: ${sem.milestone}`,
      resources:degreeResources(`${task.text} ${sem.focus_areas.join(' ')}`),minutes:120,optional:false,prerequisites:previous?[previous]:[]};previous=task.id;return node;}))};
}
export const statusLabels = {not_started:'Not started',learning:'Learning',completed:'Completed',skipped:'Skipped'};
export const progressKey = (pathId,nodeId) => `${pathId}/${nodeId}`;
export function roadmapSummary(path,progress={}){
  const status=node=>progress[progressKey(path.id,node.id)]?.status||'not_started';
  const core=path.nodes.filter(n=>!n.optional),done=core.filter(n=>status(n)==='completed').length;
  const settled=id=>['completed','skipped'].includes(status(path.nodes.find(n=>n.id===id)));
  const ready=path.nodes.filter(n=>!['completed','skipped'].includes(status(n))&&n.prerequisites.every(settled));
  const next=ready.find(n=>status(n)==='learning')||ready.find(n=>!n.optional)||ready[0];
  return {done,total:core.length,percent:core.length?Math.round(done/core.length*100):0,skipped:core.filter(n=>status(n)==='skipped').length,next,ready};
}
export function weeklyTasks(path,progress,minutes,pins=[]){
  const remaining=path.nodes.filter(n=>!['completed','skipped'].includes(progress[progressKey(path.id,n.id)]?.status));
  const planned=pins.map(id=>remaining.find(n=>n.id===id)).filter(Boolean);
  const covered=new Set(path.nodes.filter(n=>['completed','skipped'].includes(progress[progressKey(path.id,n.id)]?.status)).map(n=>n.id));
  for(const node of remaining){if(node.optional||planned.includes(node))continue;if(node.prerequisites.every(id=>covered.has(id)||planned.some(n=>n.id===id)))planned.push(node);}
  let budget=Math.max(30,Number(minutes)||300);const tasks=[];
  for(const node of planned){if(tasks.length===3||budget<=0)break;const allocated=Math.min(node.minutes,budget);tasks.push({...node,allocated});budget-=allocated;}
  return tasks;
}
