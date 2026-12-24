/**
 * Course question-setting guides.
 *
 * Each guide is written from the past-question banks lecturers uploaded for
 * that course (every course here has at least three quizzes). When a user
 * picks a course and uploads material, the guide for that course is attached
 * to the generation prompt so the AI writes questions the way that course's
 * lecturers do: the same shapes, the same kind of theory task, the same
 * subject vocabulary and the same figures.
 *
 * Lookup is by course name first (course ids differ between stores), then by
 * course code. A course not listed here gets the general standard only.
 */

export interface CourseGuide {
  name: string;
  code?: string;
  guide: string;
}

const GUIDES: CourseGuide[] = [
  {
    name: "Technical Drawing",
    code: "PE 155",
    guide:
      "Questions follow engineering-drawing conventions. Most are short multiple-choice items on drawing-board tools, set-squares, angles, plane geometry, scales, orthographic and isometric projection, and dimensioning; the options are short and close (angles, names, counts). Theory asks the student to construct or draw a named view, a polygon or tangent arcs from given dimensions in millimetres, step by step, so attach a diagram figure when the task refers to a part. Use the exact term (first-angle projection, T-square, plan, front view) from the material.",
  },
  {
    name: "Fluid Mechanics",
    guide:
      "Questions mix concept checks with numerical problems on fluid properties, pressure and manometry, hydrostatic forces, continuity, Bernoulli, viscosity, laminar flow and pipes. Multiple-choice items are short definitions or unit and reasoning checks; short-answer items give a formula or a tank or pipe situation and ask for a value with units (use g = 9.81 m/s² and water density 1000 kg/m³). Theory asks for a derivation, or to explain a condition (no-slip, velocity profile, pressure drop) with a schematic; attach a diagram figure of the tank, pipe or plate when the item refers to one.",
  },
  {
    name: "Applied Electricity",
    code: "PE 151",
    guide:
      "Questions are numerical circuit work: KVL and KCL, series and parallel networks, capacitors and capacitance, inductors and stored energy, magnetic flux, resistance, power and power factor. Multiple-choice items often give a component or coil value and ask for a calculated quantity with units; short-answer items refer to a circuit figure and ask to find labelled voltages or currents; theory asks to define terms and state their units. Give the circuit as a diagram figure when the item cannot be read without it.",
  },
  {
    name: "Principles of Thermodynamics",
    code: "EL 267",
    guide:
      "Questions are numerical and conceptual on the gas laws, closed-system processes, work and heat, internal energy, steam tables, cycles (Carnot, Rankine, Otto) and heat engines. Multiple choice asks for a value or a law; short-answer items set a multi-part calculation with marks and may give property data; theory asks to discuss why a condition is undesirable (air in a condenser, irreversibility) or judge an engineering scenario. Use a table figure for steam or property data and a diagram figure for plant or cycle layouts.",
  },
  {
    name: "Critical Thinking & Integrated Thought",
    guide:
      "No calculation questions. Multiple choice checks definitions of critical thinking, logical fallacies, credibility of sources, rhetorical devices, engineering ethics and creativity; short-answer items are fill-in-the-blank sentence completions. Theory gives a workplace or study scenario (a PhD sponsorship, a thesis defence) and asks for a reasoned judgement, so the model answer must argue from the case and name the principle or fallacy involved.",
  },
  {
    name: "Introduction to Computing",
    code: "PE 159",
    guide:
      "Multiple choice tests computer parts, input and output devices, memory units, software types, operating-system basics, the internet, word processing and file handling. Short-answer items ask for full names, abbreviations or a device type; theory asks for a list (five examples of input devices, five Office programs) and expects complete, correct lists. Keep stems on standard computing terms taught in the material; avoid advanced programming content.",
  },
  {
    name: "Digital Forensics",
    code: "CY 281",
    guide:
      "Multiple-choice items test the forensic process, rules of evidence, acquisition and imaging, chain of custody, incident response, file systems, Windows and Linux artefacts and forensic tools, often with 'all of them except' or abbreviation forms. Theory asks to list or explain steps (rules of evidence, evidence collection in a private-sector incident, order of volatility) and scenario items give a case such as a cloud incident to detect and analyse.",
  },
  {
    name: "Principles of Economics",
    guide:
      "Multiple choice tests micro and macro concepts: scarcity, demand and supply, elasticity, consumer choice, market structures, national income and government policy, often with a short scenario ('a farmer expects the price of soyabeans to rise'). Theory asks to define terms or write short notes (primary and secondary data, structured and unstructured interviews), with marks per part. Avoid numerical derivation unless the material gives the model.",
  },
  {
    name: "Communication Skills I",
    code: "PE 157",
    guide:
      "Multiple choice checks the communication process (sender, encoder, channel, feedback), listening, reading faults, grammar, sentence patterns, vocabulary and letter or report writing; options are close synonyms. Short-answer items ask the student to build a sentence to a named pattern, correct a sentence or use a word; theory asks to identify and briefly explain two or three concepts (for example reading faults), with a model answer of a few sentences.",
  },
  {
    name: "Geology of Ghana",
    code: "ES 259",
    guide:
      "Questions test Ghana's geology: the Birimian Supergroup and its volcanic belts and sedimentary basins, the Dahomeyan, Tarkwaian, Sekondi Series, Kwahu and Buem groups, cratons, supracrustal rocks, and gold and manganese deposits. Multiple choice mixes definitions, true/false-style statements and rock-unit recall; short-answer items ask for lists (basins, belts) or short definitions; theory asks for short notes on named units or explains a landform or weathering effect.",
  },
  {
    name: "Chemical Process Calculations II",
    guide:
      "Questions are numerical material and energy balances: units and dimensions, mass and energy balances on open and closed systems, potential and kinetic energy changes, flow processes, turbines, enthalpy, internal energy and heats of reaction. Multiple choice checks systems and course concepts; short-answer and theory items give a process with flow rates, heights, temperatures and pressures and ask for the unknown quantity with units, showing the balance equation. Give property data as a table figure when needed.",
  },
  {
    name: "Research Methods and Ethics",
    guide:
      "Multiple choice covers research design, literature review, sampling, data collection instruments, referencing and ethics: honesty, meta-ethics, normative and descriptive ethics, and the processes for resolving an ethical dilemma (Fox and DeMarco). Short-answer items ask to define ethics in science or name steps; theory asks to define a term or state the functions and features of a literature review or research proposal, as a list or a short paragraph.",
  },
  {
    name: "Computer Programming",
    code: "PE 351",
    guide:
      "Questions test program reading and writing: variables and data types, scope, operators, selection, loops, arrays and lists, functions, files and basic output. Multiple choice asks what a statement does or what is wrong with a fragment; short-answer items ask for a declaration, a line of code or the output of a snippet; theory gives a small problem (grade from an exam score, paired arrays of values and names) and asks for the program logic or code. Keep the language and syntax consistent with the material.",
  },
  {
    name: "Artificial Intelligence",
    code: "MA 367",
    guide:
      "Multiple choice tests agents, search strategies (BFS, DFS, uniform cost, A*, heuristic search), state-space formulation, problem characteristics and knowledge representation. Short-answer items are fill-in-the-blank definitions; theory presents a classic planning problem (for example the monkey and the banana) and asks to formulate the state space, states, operators, initial and goal state, or to compare search strategies, with a diagram figure of the state graph when useful.",
  },
  {
    name: "Basic French I",
    code: "PE 141",
    guide:
      "French language questions: vocabulary, articles and gender, plural forms, polite expressions, numbers, telling the way, family, food shops, and the present tense of common verbs (aller, être, avoir). Multiple choice and short answer are mostly fill-in-the-blank French sentences with one blank or article; theory asks to rewrite nouns in the singular and classify them by article, or a short grammar or translation task. Keep the French wording correct and at the level of the material.",
  },
  {
    name: "Organic Chemistry",
    code: "PE 257",
    guide:
      "Multiple choice tests functional groups, alkanes, alkenes and alkynes, isomerism (cis/trans, structural), nomenclature, bond types, orbital and physical properties, and reaction classes. Short-answer items ask for equations or calculations (combustion analysis, moles); theory asks to explain the commercial importance of named chemicals or compare pairs of isomers. Use standard structural formulas and IUPAC names.",
  },
  {
    name: "Mathematical Analysis",
    guide:
      "Questions test sequences and series: convergence and divergence tests, monotone and bounded sequences, comparison, ratio and root tests, power and Taylor or Maclaurin series, radius of convergence and intervals. Multiple choice asks whether a series converges or picks a test or limit; short-answer items ask for the first terms or polynomial; theory asks for proofs and precise definitions (monotone sequences, convergence) written step by step.",
  },
  {
    name: "Intermediate Microeconomics",
    code: "EC 277",
    guide:
      "Questions test consumer theory, demand and elasticity, production and cost, perfect competition, monopoly, monopolistic competition, factor markets and welfare. Multiple choice asks about curves, shifts and properties; short-answer and theory items give functions such as P = 200 - Q, TC and profit Π = P(Q)Q - TC(Q) and ask to derive or state the profit-maximising rule or output, often with a sketch. Give the data in a table figure when there are several values.",
  },
  {
    name: "General Psychology",
    code: "PE 251",
    guide:
      "Multiple choice checks the meaning and roots of psychology, schools of thought (Freud, behaviourism, humanism), personality types and traits, development stages, motivation, emotion, memory and learning; stems often use 'the word psychology comes from', 'is defined as' or 'except'. Short-answer items ask which theorist or type fits a description (Type A, Kohlberg, belongingness). Keep answers at the level of standard introductory psychology.",
  },
  {
    name: "Basic French II",
    guide:
      "French language questions: the present and near future of common verbs, partitive articles, prices and numbers, directions, Paris and train travel, daily life, and writing an email or postcard. Multiple choice and short-answer items are fill-in-the-blank sentences, matching or short comprehension questions; theory asks to translate a short French passage or email into English or to answer comprehension questions. Keep sentence structures simple and accurate.",
  },
  {
    name: "Field Mapping - Geology and Geophysics",
    code: "GL 373",
    guide:
      "Questions test magnetic properties of rocks and minerals (diamagnetism, paramagnetism, ferromagnetism, susceptibility, permeability, magnetisation, magnetic flux), Earth's field, magnetic surveying, map reading and structural measurements. Multiple choice is short true/false-style statements and calculations; short-answer items ask to define terms such as magnetic flux or susceptibility; theory asks to explain the behaviour of a class of material or the cause of a magnetic anomaly, using a sketch where helpful.",
  },
  {
    name: "Corporate Social Responsibility",
    guide:
      "Multiple choice tests entrepreneurship and enterprise: traits of an entrepreneur, types (pure entrepreneur, intrapreneur), opportunity evaluation with SWOT, PEST and PESTEL, business ownership, business plans, social responsibility and ethics, often with 'odd one out' or 'except' phrasing. A few true/false statements probe the history of the term and the risk carried by owners. Stems are short factual statements about a business term.",
  },
  {
    name: "Chemical Thermodynamics",
    code: "PE 263",
    guide:
      "Questions combine calculations and explanation: enthalpy ΔH, entropy ΔS, Gibbs free energy ΔG, spontaneity, the first and second laws, closed-system processes, piston-cylinder work and steam quality. Multiple choice and short-answer items give states, masses, pressures, volumes and temperatures and ask for heat, work, ΔH, ΔS or ΔG with units; theory asks whether a process is spontaneous or explains why, and may need a property-data table figure.",
  },
  {
    name: "Introduction to Computer Programming",
    code: "CE 163",
    guide:
      "Multiple-choice questions test Python and C++ basics: valid identifiers, data types and mutability, operators, output of short code snippets, loops, functions and syntax errors. Nearly every item is code-reading, with options that differ by one keyword, output value or type. Theory asks to read a snippet or write a short program; keep the code consistent with the language shown in the material.",
  },
  {
    name: "Digital Electronics",
    code: "RB 281",
    guide:
      "Questions cover number systems and conversion (binary, octal, decimal, hexadecimal, gray code, BCD), Boolean algebra and simplification, logic gates, combinational circuits (multiplexers, encoders, adders), counters and sequential logic. Multiple choice and short answer ask for a conversion, gate count, control-line count or simplified expression; theory asks for a Boolean proof, a truth table or the merits and demerits of digital systems. Give a truth table or logic diagram as a figure when needed.",
  },
  {
    name: "Business Entrepreneurship",
    guide:
      "Multiple choice tests the meaning and history of entrepreneurship, traits, opportunity identification, business plans, ownership forms (sole trader, partnership, company, franchise), environmental factors and resources, often with fill-in-the-blank or 'the word' stems. Short-answer items complete a definition; theory asks to list factors or differentiate two concepts (strategic and non-strategic resources) with examples.",
  },
  {
    name: "Climate Change and Carbon Balancing",
    code: "RN 273",
    guide:
      "Multiple choice checks the greenhouse effect, greenhouse gases and their global warming potential, radiative forcing, carbon footprint and offset, ecological footprint and biocapacity, climate factors, atmosphere layers and international agreements. Short-answer items ask what happens to radiation or which factors influence forcing; theory asks to explain three factors affecting climate or the difference between the troposphere and the stratosphere, with a clear numbered list.",
  },
  {
    name: "Physical and Structural Geology",
    code: "PE 161",
    guide:
      "Multiple choice tests rocks, minerals, plate boundaries, faults, folds, unconformities, metamorphism, the rock cycle and structural terms (strike, dip, anticline, syncline, hanging wall). Short-answer items are fill-in-the-blank definitions; theory asks to define a list of terms or explain what drives plate movement. Precise geological vocabulary and standard examples matter more than calculation.",
  },
  {
    name: "Applied Thermodynamics",
    guide:
      "Questions are heavily numerical: air-standard cycles (Otto, Diesel, Brayton), reciprocating compressors and volumetric efficiency, steam cycles (Rankine, Carnot), nozzles, turbines, heat exchangers, mixtures and transient energy transfer. Short-answer and theory items give pressures, temperatures, ratios and masses and ask to calculate efficiency, work, heat, volume or mass with units; theory also asks to state and explain a definition or compare cycles. Use property data as a table figure when needed.",
  },
  {
    name: "Inorganic Chemistry",
    code: "CH 171",
    guide:
      "Multiple choice covers the periodic table (groups, blocks, trends down a group), atomic structure, chemical bonding, moles and molar mass, reactions of acids, bases and salts, solutions and concentration, and descriptive chemistry of common elements. Short-answer items calculate moles, concentration, pH or pOH, or mass; theory asks to identify a group or explain a trend. Use standard periodic-table facts and IUPAC nomenclature.",
  },
  {
    name: "Heat and Mass Transfer",
    guide:
      "Questions test conduction, convection and radiation: Fourier's law and thermal conductivity units, Newton's law of cooling, the Stefan-Boltzmann law, black-body and emissivity, absorptivity, heat exchangers (parallel and counter flow), and mass transfer basics. Multiple choice is mostly units, definitions and property ratios; theory asks to state and explain a law or to differentiate two device types, and numerical items are few.",
  },
  {
    name: "Introduction to Engineering Technology",
    code: "MC 171",
    guide:
      "Questions are short multiple-choice items on engineering materials, stress and strain, bolts and threads, fatigue and endurance limit, stress concentration, bearing stress, fits and tolerances, and workshop practice. Options often give standard ratios, permissible stress values or material names. Test the practical engineering-technology level: standard values and shop-floor facts, not derivations.",
  },
  {
    name: "Basic Mechanics",
    code: "PE 167",
    guide:
      "Questions test statics and particle and rigid-body mechanics: force systems, resultant and components, equilibrium, moments and couples, friction, centre of gravity, trusses and frames, and simple rectilinear motion with constant acceleration. True/false statements probe definitions and equilibrium conditions; multiple choice mixes concept questions with short calculations (velocity, acceleration, distance, resultant); short-answer items are fill-in-the-blank definitions. Theory should give a mechanical situation — a block on a rough plane or an incline, a pulley, a light frame or a beam — and ask for a free-body diagram, resolved forces, the resultant, the moment or the force needed for equilibrium, with the arrangement shown as a diagram figure when the words alone cannot describe it. Use g = 9.81 m/s² and show units.",
  },
  {
    name: "Mathematical Methods",
    code: "PE 255",
    guide:
      "Questions test first-order and linear differential equations, separable and exact equations, integrating factors, Laplace transforms and inverse transforms, series solutions, special functions (Gamma and Beta), vectors and matrices. Multiple choice asks for the form, condition or method; short-answer items ask to solve or evaluate; theory asks for a definition or to describe a method (exactness, integrating factor) with the steps.",
  },
  {
    name: "Programming in Labview",
    code: "EL 273",
    guide:
      "Multiple-choice items test LabVIEW fundamentals: front panel and block diagram, controls and indicators, terminals, data types and wire colours (Boolean green, numeric, string), loops, arrays, clusters, file I/O and spreadsheets, and functions. Stems are short true/false-style statements or questions about what a wire, terminal or loop does. Stay on LabVIEW's visual dataflow model; do not ask about text-based code.",
  },
  {
    name: "Procedural Programming with C++",
    code: "EC 261",
    guide:
      "Questions test C++ basics: data types and ranges, input and output with cin and cout, selection and loops, functions and return values, arrays, strings, preprocessor directives and simple file processing. Short-answer and theory items give a small task (calculate the area of a trapezium, a customer charge, print the total) and ask for a complete program or the code segment; multiple choice asks about a type, syntax error or output, sometimes reading a buggy snippet.",
  },
  {
    name: "Introduction to Computer Science & Engineering",
    code: "CE 171",
    guide:
      "Multiple choice tests computer hardware and software: CPU, memory units, input and output devices, keyboards and shortcuts, operating-system features, MS Word commands, file handling and basic networking terms. Often it asks for the full name, shortcut or function of a tool. Keep to the standard first-year computer-literacy syllabus in the material.",
  },
  {
    name: "Physical and Analytical Chemistry",
    guide:
      "Questions cover atomic structure, quantum numbers, electron configuration, stoichiometry, gases, thermochemistry (ΔG°, ΔH°), solutions and solubility, gravimetric analysis, errors and uncertainty, and acid-base calculations. Short-answer and theory items give reaction data or concentrations and ask for a calculated quantity or to define systems (open, closed, isolated). Give property data as a table figure when needed.",
  },
  {
    name: "Linear Electronics",
    code: "EL 275",
    guide:
      "Multiple choice and short-answer items test diodes, rectifiers, bipolar and field-effect transistors, op-amps and amplifiers, feedback (positive and negative), oscillators and the Barkhausen criterion, active filters, power amplifiers and bridge circuits. Questions ask to differentiate two concepts, explain a condition or calculate gain, frequency or voltage; include a circuit diagram figure when the item refers to a circuit.",
  },
  {
    name: "Electronics and Instrumentation",
    code: "RN 275",
    guide:
      "Questions test measurement and instrumentation: units and standards, errors (systematic, random, loading), meters (voltmeter, ammeter, wattmeter, ohmmeter), bridges and the null method, potentiometers, transducers, signal conditioning, noise, data acquisition and display. Short-answer items ask to define a method or draw or describe a circuit such as the Wheatstone bridge; multiple choice asks about instrument selection and error sources.",
  },
  {
    name: "Principles of Management",
    guide:
      "Multiple-choice items test management definitions, the classical and modern writers (Taylor, Fayol, Drucker, Mintzberg), the functions of management (planning, organising, leading, controlling), authority, delegation, span of control, decision making and organisational structures. Many stems are 'the book X was written by' or 'management is defined as' style; options are names, functions or short definitions.",
  },
  {
    name: "Computer Graphics",
    code: "CE 273",
    guide:
      "Questions cover graphics hardware and software, line and circle drawing algorithms (DDA, Bresenham), polygon filling, 2D and 3D transformations, clipping, projections (isometric), AutoCAD commands and grips, and applications. Multiple choice asks what an algorithm or command does; short-answer items ask for applications or a short procedure (export a PDF, start a drawing). Include a diagram or sketch description when the item depends on a shape.",
  },
  {
    name: "Information and Cyber Security",
    guide:
      "Multiple choice tests information security: threats and attacks (malware, phishing, dictionary attacks), passwords and authentication, network security, the deep and dark web, cookies, incident response, policies and controls, and security tools. Short-answer items may be multi-select or 'choose two actions' scenarios about detecting an attacking host or planning a computer security incident response capability. Theory asks to explain a concept or category with examples; use the course's standard security vocabulary.",
  },
  {
    name: "E-Commerce",
    code: "LT 275",
    guide:
      "Multiple-choice items test e-commerce definitions, models (B2B, B2C, C2C), digital goods and services, internet and mobile commerce, social media marketing, electronic payment, security and legal issues, and suitable products for online sale. Stems ask 'which is an example or not an example' or the meaning of a term; keep options close in meaning and grounded in the material.",
  },
  {
    name: "Database Systems",
    guide:
      "Multiple-choice items test database concepts and SQL: purpose of a DBMS and SQL, data models, relations, tuples, attributes, keys (primary, foreign, candidate), entity-relationship design, normalisation (1NF to 3NF), transactions and integrity constraints. Stems often ask what a clause does, which term means a given definition, or which step is NOT part of database design. Short SQL-reading items should use the standard SQL syntax in the material.",
  },
  {
    name: "Differential Equations",
    code: "CE 265",
    guide:
      "Questions cover order and degree, first-order equations (separable, homogeneous, exact, linear, integrating factors), applications such as tank mixing, second-order linear equations, Laplace transforms and inverse transforms, and initial and boundary conditions. Multiple choice asks for order, type, transform or solution; short-answer items ask for the conditions needed or the solution; theory asks for a definition or to solve an equation showing the method.",
  },
  {
    name: "Economic and Exploration Geology",
    code: "MN 277",
    guide:
      "Questions test ore deposits, magmatic and hydrothermal processes, mineral economics, exploration methods (geological, geochemical, geophysical), mining and concentration terms. Short-answer items ask to list minerals of a metal, factors that form an ore deposit, or the difference between precious and base metals; theory asks for short definitions (enrichment factor, redox potential) or explains a deposit type. Lists and precise examples are the expected answer form.",
  },
  {
    name: "Mineral Processing and Analysis",
    code: "MN 279",
    guide:
      "Questions test comminution and separation: crushing, grinding, screening, classification, hindered settling, cyclones, jigs, magnetic and electrostatic separation, flotation and sampling. Multiple choice mixes true/false statements about equipment behaviour with standard definitions; short-answer items ask to compare two machines in a table or name the forces and size ranges in a cyclone. Keep answers practical and plant-oriented.",
  },
  {
    name: "Drilling Operations and Equipment",
    code: "PE 273",
    guide:
      "Questions cover drilling rigs and their systems (hoisting, rotating, circulating, well control), drillstring components (drillpipe, drill collar, kelly), bits, drilling fluids, casing, BOP stacks, pipe tallying, kicks and blowouts. Short-answer items ask what a component is or why a practice matters; multiple choice and theory items include a drillstring or hole situation with lengths and diameters to calculate volumes, pressures or string weight. Use a diagram figure for a rig layout or BOP stack when needed.",
  },
  {
    name: "Physical Chemistry",
    guide:
      "Multiple choice tests thermodynamics and related topics: system and surroundings, state functions, enthalpy, entropy, free energy, thermochemistry, gases, solutions and acid-base strength, phase equilibria and reaction spontaneity. Many items are short true/false-style statements; some short-answer items ask for simple properties or examples (anhydrides, uses). Calculate only with the data in the material.",
  },
  {
    name: "Linear Algebra",
    code: "CE 169",
    guide:
      "Questions test complex numbers, matrices and determinants, systems of linear equations, eigenvalues and eigenvectors, vector spaces, and transformations. Multiple choice and short-answer items give a small matrix or complex expression and ask to find roots, eigenvalues, a determinant, modulus or argument; theory asks to show a result or find the eigenvectors of a given matrix. Keep matrices and arithmetic exact, and give the matrix as a table figure when it is large.",
  },
  {
    name: "Mineralogy and Petrology",
    guide:
      "Multiple-choice items test the Earth's layers, rock types (igneous, sedimentary, metamorphic) and their formation, minerals and their properties, the rock cycle, textures and structures, and plate tectonics. Stems are standard recall and understanding questions about the origin or classification of a rock or mineral; options are geological process names or rock types.",
  },
  {
    name: "Probability and Statistics II",
    guide:
      "Questions test probability and statistics: events, mutually exclusive and independent events, conditional probability, random variables and their distributions (binomial, Poisson, normal), expectation, variance and standard deviation, moment-generating functions, sampling distributions and estimation. Multiple choice and short-answer items give a situation (an urn of balls, a fair die, a disease sample) and ask for a probability, parameter or mean; theory asks for a derivation or a named distribution, often with a table of values.",
  },
  {
    name: "Electrical Machines",
    guide:
      "Questions test DC machines (generators and motors), their parts (armature, field, poles, commutator), EMF and torque equations, shunt and series machines, losses, efficiency and cooling, with some AC machine basics. Multiple choice gives a speed or flux change or a build-up fault and asks for the result or the reason; theory asks to explain a design or rating choice such as short-time duty or cooling ducts.",
  },
  {
    name: "Manufacturing Technology",
    guide:
      "Questions cover machining and joining: milling operations and types, lathe machines and operations, drilling, cutting tools, welding, indexing, CNC program steps and manufacturing materials. Theory asks to briefly explain a process or name types; short-answer items ask for steps or lists (types of lathe, CNC processing steps); multiple choice asks about a tool feature or the best machine for a job. Answers should be practical workshop knowledge.",
  },
  {
    name: "Strength of Materials II",
    code: "MC 277",
    guide:
      "Questions test beams, struts and columns: bending stress, shear stress, section modulus, shape factor, moment of resistance, slenderness ratio, eccentric loading, buckling, strain energy and design limits. Short-answer items give a section or strut (dimensions, length, curvature) and ask to calculate stress, deflection, shape factor or load; theory asks to define terms such as slenderness ratio and their effect on design. Show units and use the data in the material.",
  },
  {
    name: "Gathering and Transportation of Oil and Gas",
    guide:
      "Multiple-choice items test surface production facilities: pipelines and gathering systems, flow assurance, corrosion and coating, pigging, storage types (above-ground, salt cavern, depleted reservoir), SCADA, separation and measurement (BS&W, thief sample). Stems ask the purpose or type of equipment and operating practice; keep answers to standard oil and gas field terminology in the material.",
  },
  {
    name: "Real Analysis",
    code: "MA 273",
    guide:
      "Questions test metric spaces, real numbers, sets and bounds, sequences and series, limits, continuity, differentiability and uniform convergence. Many items are 'which of the following are true' about functions (Dirichlet, Thomae) or definitions; short-answer items give a metric or sequence and ask to prove a property or decide convergence. Keep the tests of convergence and continuity rigorous, with counterexamples.",
  },
  {
    name: "Analytical Chemistry",
    code: "ES 275",
    guide:
      "Questions test solution preparation and concentration (molarity, molality, % w/v and % w/w, dilution), stoichiometry, gravimetric and volumetric analysis, sampling and homogeneity, errors, acid-base and redox equilibria, and instrumental methods. Short-answer and theory items give a volume or mass and ask to calculate millimoles or describe how to prepare a solution; use a data table when several compounds are listed.",
  },
  {
    name: "Risk Management",
    code: "ES 371",
    guide:
      "Multiple-choice items test risk concepts: risk assessment (qualitative vs quantitative), threats and vulnerabilities, controls, incident response, business continuity, security policies, evidence and resources. Stems ask what risk means in a given analysis or scenario (a virus hoax email) and which response or control fits; options are standard security and management terms.",
  },
  {
    name: "Circuit Theory",
    guide:
      "Questions test DC and AC circuit analysis: Ohm's and Kirchhoff's laws, series-parallel reduction, mesh and nodal analysis, superposition, Thevenin and Norton theorems, maximum power transfer, transient response and two-port network parameters. Multiple choice and short-answer items ask for a theorem statement, an equivalent circuit value or a voltage or current from a circuit figure; theory explains how a theorem helps solve a complex network. Provide the circuit as a diagram figure whenever values are labelled on it.",
  },
  {
    name: "Principles of Natural Gas Engineering",
    guide:
      "Multiple-choice items test natural gas origins and reservoirs, reservoir types (conventional, coal-bed methane, shale), gas properties, phase behaviour, hydrates, storage, processing and transportation, and environmental points. Many stems are true/false-style claims about gas, sometimes asking which statement is false; keep answers to standard gas-engineering facts in the material.",
  },
  {
    name: "Drilling Engineering I",
    guide:
      "Questions test drilling methods (rotary, percussive, down-the-hole), rig types and selection, drilling fluids and their functions, cuttings removal, casing and cementing, formation pressure control and primary and secondary pressure control. Multiple choice is often true/false-style statements about drilling practice; theory asks to compare control systems or choose a rig for a site condition (water depth, weather) and justify the choice.",
  },
  {
    name: "Introduction to Mining",
    code: "GL 261",
    guide:
      "Questions test mining terms and methods: prospecting and exploration, surface and underground mining, open-pit benches and slope angles, adits, shafts and declines, unit operations, equipment, and mine planning. Theory and short-answer items ask to explain terms with annotated diagrams or sketches, compare methods, or discuss how a mine's life affects equipment selection. Terminology and sketching of mine features are key.",
  },
  {
    name: "Elements of Mining",
    code: "MN 171",
    guide:
      "Questions test opening-up of deposits, shaft and adit layout, underground and surface mining methods, rock properties (abrasiveness, porosity, strength), blasting and explosives, support and ventilation. Theory asks to explain rock properties and their importance, or the Protodyakonov rock resistance factor, often with marks; short-answer items ask to list advantages, disadvantages or features. Answers should use mining terms and sketches where asked.",
  },
  {
    name: "Electrical Engineering Drawing",
    code: "EL 171",
    guide:
      "Questions test electrical drawings and standards: single-line diagrams, schematic and wiring diagrams, symbols, layout, block diagrams, distribution systems, machine drawings, equipment rating and standard codes such as the NEC. Theory asks to justify a statement about DC machine behaviour and design, while multiple choice checks standards, symbols and drafting practice.",
  },
  {
    name: "Comminution",
    code: "MR 271",
    guide:
      "Questions test crushing and grinding: liberation, comminution circuits, jaw, gyratory and cone crushers, ball and rod mills, screening, classification, particle size analysis and energy laws. Multiple choice mixes definitions with true/false-style statements about particle behaviour and equipment; short-answer items ask to define grinding or state the advantages of dry and wet grinding.",
  },
  {
    name: "Basic Physical Chemistry",
    code: "MA 279",
    guide:
      "Multiple-choice items test the first and second laws of thermodynamics, internal energy, enthalpy, entropy, free energy, heat capacity, thermochemistry, phase and chemical equilibrium, and heat engines (efficiency). Stems ask about definitions, sign conventions or a simple efficiency ratio; keep calculations to standard formula application with data from the material.",
  },
  {
    name: "Workshop Technology and Practice (L200)",
    code: "EL 271",
    guide:
      "Questions test workshop materials and processes: gauges and measurement (limit, snap, feeler), fits and tolerances, marking out, bench work, lathe and milling operations, welding, electrical materials and cables, and workshop safety. Short-answer items fill blanks or name types; theory asks to state classifications, types of cables and their applications, or explain a process, with marks stated per part.",
  },
  {
    name: "Numerical Methods",
    guide:
      "Questions test numerical techniques: error types (truncation, round-off, inherent, relative, absolute), root finding (bisection, false position, secant, Newton-Raphson), interpolation, direct and iterative solution of linear systems (Gauss elimination, Gauss-Seidel, diagonal dominance), numerical integration and differential equations. Items give an equation or matrix and ask for the root or the next iterate; theory asks for a definition, the convergence condition or the method's formula.",
  },
  {
    name: "Operating Systems",
    code: "CE 375",
    guide:
      "Questions test operating-system roles and services, processes and threads, memory management, file systems, I/O and device management, networking basics, the internet and the World Wide Web, and common abbreviations (DNS, TCP, URL). Short-answer items ask for the full form of abbreviations or a brief definition; theory asks to define an OS and list services or to differentiate two concepts with marks.",
  },
  {
    name: "Land Economics",
    guide:
      "Multiple-choice items test land as a resource, land tenure and rights, land rent and the theory of rent, von Thünen's location theory, highest and best use, land use feasibility, comparative advantage and land markets, with some Ghana-specific policy and institutions. Stems ask for definitions, theory names and the criteria used for land-use decisions.",
  },
  {
    name: "Land Information Systems",
    guide:
      "Multiple-choice items test land information systems: cadastre (fiscal, legal, multipurpose), land administration, analogue versus digital LIS, databases and DBMS, spatial data, surveying and mapping, implementation and Ghana's land sector agencies. Stems ask which class or component fits a description or which statement is NOT true about LIS.",
  },
  {
    name: "Urban Planning",
    code: "GM 473",
    guide:
      "Multiple-choice items test urban planning principles and history: plans (comprehensive, structure, local, district), zoning, land use, housing, urban growth, decentralised planning in Ghana, planning institutions and public participation. Stems ask the purpose of planning, the type of plan, or which item is NOT part of a plan or process.",
  },
  {
    name: "Logic and Critical Thinking",
    guide:
      "Multiple-choice items test critical thinking and logic: definitions of critical thinking, reasoning and argument, premises and conclusions, fallacies, evidence and credibility, the Paul-Elder framework, and evaluating claims. Stems ask which statement best defines a concept, which inference is valid, or what a situation illustrates; options are close in wording, so the key must be the most precise definition.",
  },
  {
    name: "Environmental Management",
    code: "CE 365",
    guide:
      "Questions test environmental pollution and management: air pollutants (carbon monoxide, dust, gases), their sources, effects and control, mine and industrial emissions, water and waste management, greenhouse gases, and environmental laws and standards. Short-answer items are fill-in-the-blank or list questions with marks; theory asks to give classifications or two mechanisms to limit emissions; multiple choice includes simple temperature or concentration comparisons.",
  },
  {
    name: "Geographical Information Systems",
    code: "ES 455",
    guide:
      "Multiple-choice items test GIS fundamentals: spatial and non-spatial data, data models (raster, vector), coordinate systems, map projections and UTM zones, data capture, topology, spatial analysis (overlay, buffering, interpolation), database concepts and GIS applications. Stems ask which statement is NOT part of GIS, which projection or zone applies, or which analysis method answers a query.",
  },
  {
    name: "AC Machines",
    code: "EL 375",
    guide:
      "Questions are mostly calculations on AC circuits and machines: reactance, impedance, inductance, capacitance, power factor, phasors, single-phase and three-phase supply, transformers and AC generators and motors. Short-answer and multiple-choice items give a coil, capacitor or supply frequency and ask for reactance, impedance, current or power; theory asks for a phasor or waveform calculation. Use standard formula tables and a circuit diagram figure when needed.",
  },
];

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const BY_NAME = new Map(GUIDES.map((g) => [norm(g.name), g]));
const BY_CODE = new Map(
  GUIDES.filter((g) => g.code).map((g) => [norm(g.code as string), g])
);

/** Guide text for a course, or null when the course has no guide yet. */
export function getCourseGuide(
  courseName?: string | null,
  courseCode?: string | null
): string | null {
  if (courseName) {
    const byName = BY_NAME.get(norm(String(courseName).slice(0, 120)));
    if (byName) return byName.guide;
  }
  if (courseCode) {
    const byCode = BY_CODE.get(norm(String(courseCode).slice(0, 40)));
    if (byCode) return byCode.guide;
  }
  return null;
}

/** Exposed for tests and route wiring: the course names that have a guide. */
export const COURSE_GUIDE_NAMES = GUIDES.map((g) => g.name);
