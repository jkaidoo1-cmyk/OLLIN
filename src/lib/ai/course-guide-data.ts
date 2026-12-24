/**
 * Course question-setting data.
 *
 * Every entry comes from a review of the saved past-paper bank in the app
 * (653 papers, 14,112 questions). Only courses with at least three saved
 * papers have an entry. `profile` gives the measured paper shape; the other
 * fields describe how that course's papers word and shape each question type.
 * course-guides.ts turns each entry into the guide text for the AI prompt.
 */

export interface CourseGuideData {
  name: string;
  code?: string;
  /** Measured shape: paper count, question count, typical paper size, type mix. */
  profile: string;
  /** How multiple-choice items are built in this course's papers. */
  mc?: string;
  /** How short-answer items are built and marked. */
  sa?: string;
  /** How true/false items are built. */
  tf?: string;
  /** How theory (long written) items are built and marked. */
  theory?: string;
  /** Main topics, terms and values used in the papers. */
  focus: string;
}

export const COURSE_GUIDE_DATA: CourseGuideData[] = [
  {
    name: "AC Machines",
    code: "EL 375",
    profile:
      "3 saved papers (53 questions), about 18 per paper: 70% short-answer calculations (2 marks), 28% multiple choice (1 mark), 2% theory (10 marks).",
    mc: "Single numerical items: a coil, capacitor or L-C-R circuit is given in words and the options are values with units; a few ask for a waveform or a power value.",
    sa: "Worked calculations with parts (a), (b), (c): reactance, impedance, current, power, resonance, r.m.s. and average values. The answer is a value with its unit.",
    theory:
      "10-mark multi-part calculation on an a.c. waveform or phase diagram: peak-to-peak voltage, frequency, period and phase angle.",
    focus:
      "A.c. circuits and machines: reactance, impedance, inductance, capacitance, resonance, power factor, phasors, transformers, single- and three-phase supply. Use standard formulas and supply frequencies such as 50 Hz.",
  },
  {
    name: "Analytical Chemistry",
    code: "ES 275",
    profile:
      "3 saved papers (66 questions), 22 per paper: 70% multiple choice (1 mark), 24% short answer (2 marks), 6% theory (10 marks).",
    mc: "Fill-in-the-blank and true/false-style statements on solution terms, orbitals and oxidation state, plus short numerical items (millimoles, concentration, mass).",
    sa: "Multi-part stoichiometry calculations with molar masses given: mass, millimoles, % w/v, dilution and precipitation.",
    theory:
      "Describe the preparation of a solution step by step (weigh, dissolve, dilute to volume), for several concentrations or units in one item.",
    focus:
      "Solutions and concentration (molarity, % w/w, % w/v, % v/v), stoichiometry, gravimetric analysis, sampling, errors, acid-base and redox equilibria. Give molar masses and volumes in the stem.",
  },
  {
    name: "Applied Electricity",
    code: "PE 151",
    profile:
      "30 saved papers (731 questions), 24-25 per paper: 96% multiple choice (1 mark), 3% short answer (1-2 marks), 1% theory (10 marks).",
    mc: "Mostly 4 options: short calculations (mmf, induced emf, energy, resistance), definitions with a blank, and true/false-style statements (T or F) on magnetic and capacitor laws. Options are values with units or short terms.",
    sa: "Refers to a numbered figure (Fig. 1, Fig. 3) and asks for a labelled voltage or current using a named theorem.",
    theory:
      "10 marks: define terms and state their units, or a full coil/circuit calculation in parts.",
    focus:
      "Capacitance and capacitors, magnetic flux and inductance, hysteresis, resistance, power, d.c. and a.c. circuits, Thevenin's theorem. State units in answers.",
  },
  {
    name: "Applied Thermodynamics",
    profile:
      "6 saved papers (150 questions), 24-27 per paper: 45% short answer (mostly 1 mark), 29% multiple choice (1 mark), 25% theory (10 marks).",
    mc: "Concept checks on cycles, work ratio and efficiency, plus short cycle calculations (Carnot, Otto, Diesel, Brayton) with 4 or 5 options.",
    sa: "Single-step numerical items: compression ratio, efficiency, volume or work. The answer is a value with units; many items have parts (a), (b), (c).",
    theory:
      "10 marks: multi-part problems on compressors, steam cycles, combustion or gas cycles; ask for the property, equation and final value.",
    focus:
      "Air-standard cycles, reciprocating compressors and volumetric efficiency, steam cycles (Carnot, Rankine), nozzles, turbines, heat exchangers and combustion. Most items are numerical.",
  },
  {
    name: "Artificial Intelligence",
    code: "MA 367",
    profile:
      "9 saved papers (221 questions), 20-33 per paper: 73% multiple choice (1 mark), 23% short answer (1 mark), 4% theory (10 marks).",
    mc: "4 options: agents, search strategies (BFS, DFS, A*, heuristic search), state-space ideas, logic and knowledge representation; some true/false statements and 'which' items.",
    sa: "One-line fill-in-the-blank definitions and names (for example who coined the term artificial intelligence); 1 mark.",
    theory:
      "10 marks: compare informed and uninformed search, or formulate the states, operators, initial state and goal for a classic planning problem (such as monkey and banana).",
    focus:
      "Agents, problem characteristics, uninformed and informed search, game playing, knowledge representation, perceptrons, Bayes rule. Keep stems at the level of standard AI search and representation.",
  },
  {
    name: "Basic French I",
    code: "PE 141",
    profile:
      "9 saved papers (218 questions), 24-25 per paper: 55% multiple choice (1 mark), 45% short answer (mostly 1 mark, some 2), 1 theory item (10 marks).",
    mc: "Fill-in-the-blank French sentences: choose the correct article, pronoun, verb form, number or polite expression; options are single French words.",
    sa: "Fill blanks with the right verb form or number (soixante et onze = 71), or write a short French phrase; 1-2 marks.",
    theory:
      "Put a list of nouns into the singular and sort them by article (masculine, feminine) in a table.",
    focus:
      "Vocabulary, articles and gender, plural forms, numbers, polite expressions, family, food shops, telling the way, and the present tense of être, avoir, aller and venir. Keep the French correct and simple.",
  },
  {
    name: "Basic French II",
    profile:
      "7 saved papers (152 questions), 21-22 per paper: 77% multiple choice (1 mark), 20% short answer (1-2 marks), 3% theory (mostly 10 marks).",
    mc: "Fill-in-the-blank French sentences: time, prices, directions, partitive articles, train and travel phrases; one French word or phrase per blank.",
    sa: "Supply the missing verb or article, or put jumbled words into a correct sentence (Il y a des clients dans le magasin).",
    theory:
      "Rewrite a short French passage in the passé composé, or answer comprehension questions on a short story.",
    focus:
      "Daily life, Paris and train travel, prices and numbers, partitive articles, near future, writing an email or postcard. Keep sentence structures simple and accurate.",
  },
  {
    name: "Basic Mechanics",
    code: "PE 167",
    profile:
      "5 saved papers (117 questions), 23-24 per paper: 53% multiple choice (1 mark), 34% true/false (1 mark), 13% short answer (1-2 marks).",
    mc: "4 or 5 options: definitions and statements on forces, moments, friction, equilibrium, trusses and motion; some ask for a short resultant or acceleration.",
    tf: "Statements on equilibrium, friction (F = μR), frames and 3D force-couple systems. A false item reverses a condition or calls a determinate frame indeterminate.",
    sa: "Fill-in-the-blank terms: linear momentum, force, moment; 1-2 marks.",
    focus:
      "Statics and particle and rigid-body mechanics: force systems, resultant and components, moments and couples, friction, centre of gravity, trusses and frames, rectilinear motion. Use g = 9.81 m/s² and include units.",
  },
  {
    name: "Basic Physical Chemistry",
    code: "MA 279",
    profile:
      "3 saved papers (59 questions), about 21 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: definitions and statement completion on the first and second laws, internal energy, enthalpy, entropy, free energy, heat capacity and spontaneity. Stems often read 'is called' or 'is applicable to'.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions, sign conventions and standard formula application.",
    focus:
      "Thermodynamic terms, sign conventions, the Gibbs-Helmholtz equation, closed-system processes, thermochemistry, phase and chemical equilibrium, heat engines and efficiency.",
  },
  {
    name: "Business Entrepreneurship",
    profile:
      "6 saved papers (129 questions), 12-24 per paper: 91% multiple choice (1 mark), 4% short answer (2 marks), 5% theory (10 marks).",
    mc: "Definitions and identification with blanks, 'which of the following', odd-one-out and except forms: entrepreneur traits, types, business plan, ownership forms and the marketing mix.",
    sa: "Complete two blanks in a definition, or list two sources of business ideas (2 marks).",
    theory:
      "10 marks: state and explain critical factors in the pre-start-up and start-up phases, or list factors with examples.",
    focus:
      "Entrepreneurship meaning and history, traits, opportunity evaluation, SWOT, PEST and PESTEL, business plans, sole trader/partnership/company/franchise, strategic and non-strategic resources.",
  },
  {
    name: "Chemical Process Calculations II",
    profile:
      "10 saved papers (235 questions), 21-25 per paper: 66% multiple choice (1 mark), 14% short answer (2 marks), 20% theory (10 marks).",
    mc: "4 options: which type of system a process is (isolated, adiabatic), sign conventions, energy-balance terms and special cases (flow work, enthalpy).",
    sa: "One-step energy or mass balance with given flow rates, heights, temperatures and pressures; answer in J or kJ, or a short 'why' explanation.",
    theory:
      "10 marks: define a state function with an example, or explain why ΔKE, ΔPE or flow work was included in a worked steam-turbine example.",
    focus:
      "Steady- and unsteady-state mass and energy balances, open and closed systems, internal energy, enthalpy, flow work, kinetic and potential energy. State units and show the balance equation.",
  },
  {
    name: "Chemical Thermodynamics",
    code: "PE 263",
    profile:
      "6 saved papers (112 questions), 14-23 per paper: 76% multiple choice (1 mark), 14% short answer (1 mark), 10% theory (10 marks).",
    mc: "4 or 5 options: mostly numerical values for pressure, enthalpy, entropy or Gibbs energy in a described process; some definitions and true/false-style statements.",
    sa: "One-step calculation such as work or ΔH for a piston-cylinder or a reaction with given data; answer with units.",
    theory:
      "10 marks: calculate ΔH° and ΔS° from a property table, or explain why the Carnot cycle is not a realistic model for a steam power plant.",
    focus:
      "ΔH, ΔS, ΔG, spontaneity, first and second laws, closed-system processes, piston-cylinder work, reaction enthalpy and entropy, steam quality. Give property data in the stem.",
  },
  {
    name: "Circuit Theory",
    profile:
      "3 saved papers (74 questions), 24-25 per paper: 82% multiple choice (1 mark), 9% short answer (1 mark), 8% theory (10 marks).",
    mc: "4 or 2 options: theorem statements, equivalent-circuit values and network properties (superposition, Thevenin, Norton, gyrator, two-port parameters); some true/false statements and some figure-based items (fig. 5).",
    sa: "Short theorem or true/false-style checks (for example whether Norton and Thevenin circuits convert with the current divider rule).",
    theory:
      "10 marks: use superposition or another theorem on a circuit figure to find a labelled voltage, or explain how the theorem helps solve a complex network.",
    focus:
      "Ohm's and Kirchhoff's laws, mesh and nodal analysis, superposition, Thevenin and Norton theorems, maximum power transfer, transients, two-port networks. Give a circuit diagram when values are labelled on it.",
  },
  {
    name: "Climate Change and Carbon Balancing",
    code: "RN 273",
    profile:
      "6 saved papers (149 questions), 16-32 per paper: 84% multiple choice (1 mark), 10% short answer (1-2 marks), 6% theory (10 marks).",
    mc: "Many 2-option true/false statements on greenhouse gases, radiative forcing, carbon markets and footprints, mixed with 4-option concept questions.",
    sa: "State or list items: factors that influence radiative forcing, three mitigation options in transport (1-2 marks).",
    theory:
      "10 marks: explain three factors that affect climate, or the difference between cap and trade and baseline and credit.",
    focus:
      "Greenhouse effect, greenhouse gases and global warming potential, radiative forcing, carbon footprint and offset, ecological footprint and biocapacity, atmosphere layers, international agreements.",
  },
  {
    name: "Comminution",
    code: "MR 271",
    profile:
      "3 saved papers (94 questions), 23-47 per paper: 88% multiple choice (1 mark), 12% short answer (1 mark).",
    mc: "Mostly 4-option true/false-style statements (about 70%): equipment behaviour, particle size, liberation, circuits and sampling; a few 'which' or 'except' items.",
    sa: "Briefly explain a mechanism or list advantages, such as how single- and double-toggle crushers work (1 mark).",
    theory:
      "No theory items appear in the saved papers; any written item should stay on equipment description and process explanation.",
    focus:
      "Crushing and grinding: liberation, comminution circuits, jaw, gyratory and cone crushers, ball and rod mills, screening, classification, particle size analysis, energy laws, dry and wet grinding.",
  },
  {
    name: "Communication Skills I",
    code: "PE 157",
    profile:
      "10 saved papers (231 questions), 23-24 per paper: 66% multiple choice (1 mark), 32% short answer (1-2 marks), 1% theory (1 or 10 marks).",
    mc: "4 options: grammar and usage (tense, concord, sentence correction, word order), communication process concepts and vocabulary; options are close wordings.",
    sa: "Label a sentence pattern with slashes (SVC, SVO, ASVOOA), correct a faulty sentence, or complete a reported-speech item; 1-2 marks.",
    theory:
      "Identify and briefly explain two reading faults and say how a reader can avoid each one.",
    focus:
      "Communication process (sender, encoder, channel, feedback), listening, reading faults, grammar, sentence patterns, vocabulary, letter and report writing, reported speech.",
  },
  {
    name: "Computer Graphics",
    code: "CE 273",
    profile:
      "4 saved papers (84 questions), 21 per paper: 95% multiple choice (1 mark), 5% short answer (1 mark).",
    mc: "4 options: what an algorithm, command or display term does (DDA, Bresenham, clipping, isometric projection, AutoCAD commands, grips, TRIM, image space).",
    sa: "Short application or experience note, or a brief procedure (for example export a drawing to PDF); 1 mark.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short procedures and applications.",
    focus:
      "Graphics hardware and software, line and circle drawing algorithms, polygon filling, 2D and 3D transformations, clipping, projections, AutoCAD commands, applications.",
  },
  {
    name: "Computer Programming",
    code: "PE 351",
    profile:
      "9 saved papers (213 questions), 23-24 per paper: 84% multiple choice (1 mark), 8% true/false (1 mark), 7% theory (10 marks), 1% short answer.",
    mc: "4 options: keywords, libraries, output or error of a short code fragment, and language facts (Python, VB.NET, C# in the bank). Options differ by one keyword, value or type.",
    tf: "Single statements about loops, variable scope, static declarations and language behaviour.",
    theory:
      "10 marks: write a program for a stated case (for example a car-rental discount by days), using the language and syntax shown in the material.",
    focus:
      "Variables and data types, scope, operators, selection, loops, arrays and lists, functions, files, exceptions, output. Keep the language consistent with the material.",
  },
  {
    name: "Corporate Social Responsibility",
    profile:
      "6 saved papers (134 questions), 19-24 per paper: 96% multiple choice (1 mark), 4% true/false (1 mark).",
    mc: "4 options: definitions, attributes, arguments and steps in the auditing process, mostly on entrepreneurship, governance and social responsibility; some 'which of these' items.",
    tf: "Single claims about entrepreneurs, intrapreneurs and risk, or about social responsibility and profit.",
    focus:
      "Entrepreneur and intrapreneur traits, SWOT, PEST and PESTEL, business ownership, business plans, social responsibility and ethics, corporate governance, stakeholders, sustainable initiatives.",
  },
  {
    name: "Critical Thinking & Integrated Thought",
    profile:
      "17 saved papers (419 questions), 16-29 per paper: 91% multiple choice (1 mark), 7% short answer (1-2 marks), 2% theory (10 marks).",
    mc: "4 options: application of concepts to short cases (premises, credibility, rhetorical devices, fallacies, ethics, umbrella analysis, systems thinking), plus true/false-style statements.",
    sa: "Name the fallacy or concept in a blank or after a short quote (herring, hasty generalization); 1-2 marks.",
    theory:
      "10 marks: apply two credibility techniques to a written submission, or give a reasoned judgement on a workplace or study scenario and name the principle involved.",
    focus:
      "Critical thinking definitions, logic and fallacies, credibility of sources, rhetorical devices, engineering ethics, creativity and brainstorming, systems thinking, integrated thought. The model answer must argue from the case.",
  },
  {
    name: "Database Systems",
    profile:
      "4 saved papers (109 questions), 22-30 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: SQL clauses and commands (DDL, SET TRANSACTION), data models, keys, cardinality, normalisation and transactions; many fill-in-the-blank and 'choose three' or 'which' forms.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short definitions and SQL reading.",
    focus:
      "DBMS purpose, SQL, relations, tuples, attributes, primary and foreign keys, entity-relationship design, normalisation to 3NF, transactions, integrity constraints. Use standard SQL syntax.",
  },
  {
    name: "Differential Equations",
    code: "CE 265",
    profile:
      "4 saved papers (81 questions), 20-21 per paper: 80% multiple choice (1 mark), 5% short answer (2 marks), 15% theory (10 marks).",
    mc: "4 options: order and degree, type of equation, integrating factor, Laplace or inverse transform, and solution form. Many options are short formulas.",
    sa: "Write a standard form or identity (for example the Beta function in trigonometric form); 2 marks.",
    theory:
      "10 marks: state when an equation is linear and explain, or solve a second-order equation by Laplace transforms with initial conditions, showing the steps.",
    focus:
      "Order and degree, separable, homogeneous, exact and linear first-order equations, integrating factors, tank-mixing applications, second-order linear equations, Laplace and inverse transforms, initial and boundary conditions.",
  },
  {
    name: "Digital Electronics",
    code: "RB 281",
    profile:
      "6 saved papers (151 questions), 24-26 per paper: 93% multiple choice (1 mark), 4% short answer (1 mark), 3% theory (10 marks).",
    mc: "4 options: number-system conversions, logic gates and Boolean simplification, multiplexers, encoders, flip-flops, counters and converters; options are values, expressions or terms.",
    sa: "Short numerical or simplification task: resolution of a converter, a K-map simplification or control-line count; 1 mark.",
    theory:
      "10 marks: define a parity bit and write Hamming (7,4) codes for a data word, or simplify a Boolean function by K-map and draw the logic circuit.",
    focus:
      "Binary, octal, decimal, hexadecimal, gray code and BCD conversions, Boolean algebra, logic gates, combinational circuits, counters and sequential logic. Give a truth table when needed.",
  },
  {
    name: "Digital Forensics",
    code: "CY 281",
    profile:
      "11 saved papers (275 questions), 25 per paper: 91% multiple choice (1 mark), 8% theory (10 marks).",
    mc: "4 options: forensic phases, rules of evidence, acquisition and imaging, chain of custody, incident response, Windows and Linux artefacts, file systems (NTFS, ext4) and tools; many 'which' and 'all except' forms.",
    theory:
      "10 marks: explain the tasks completed before searching for evidence, or list the general guidelines for testifying in court; answers are full lists with a sentence each.",
    focus:
      "Forensic process, evidence rules, acquisition and imaging, chain of custody, incident response, file systems, Windows and Linux artefacts, cloud and anti-forensics, forensic tools.",
  },
  {
    name: "Drilling Engineering I",
    profile:
      "3 saved papers (79 questions), 26-27 per paper: 97% multiple choice (1 mark), 3% theory (10 marks).",
    mc: "Mostly true/false-style statements on percussive and rotary drilling, rigs, drilling fluids, cuttings removal, casing and pressure control, plus 4-option tool and method items.",
    theory:
      "10 marks: choose the most suitable rig for a stated site (water depth, weather) and justify the choice, or compare pressure-control systems.",
    focus:
      "Rotary, percussive and down-the-hole drilling, rig types and selection, drilling fluids and their functions, cuttings removal, casing and cementing, formation pressure and kick control.",
  },
  {
    name: "Drilling Operations and Equipment",
    code: "PE 273",
    profile:
      "4 saved papers (69 questions), 10-31 per paper: 64% multiple choice (1 mark), 35% short answer (1 mark), 1% theory (10 marks).",
    mc: "4 options: purpose or name of drillstring and rig equipment (crossover sub, kelly, BOP, sheaves), kick detection, hoisting wear and drilling-fluid practice; some true/false statements.",
    sa: "One-sentence definition or reason (what is a kick, why avoid an active pit as a hole-fill indicator); 1 mark.",
    theory:
      "10 marks: calculate drillstring volume, displacement or string weight from pipe lengths and diameters in a borehole.",
    focus:
      "Rigs and rig systems (hoisting, rotating, circulating, well control), drillpipe, drill collars, kelly, subs, bits, drilling fluids, casing, BOP stacks, pipe tally, kicks and blowouts. Use g = 9.81 m/s² where weight is asked.",
  },
  {
    name: "E-Commerce",
    code: "LT 275",
    profile:
      "4 saved papers (98 questions), 22-26 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: definitions, models (B2B, B2C, C2C), digital goods, payment, security and products suited to online sale; many fill-in-the-blank and 'which is not an example' stems.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and standard examples.",
    focus:
      "E-commerce definitions and models, internet and mobile commerce, social media marketing, electronic payment, security and legal issues, web services and user-generated content.",
  },
  {
    name: "Economic and Exploration Geology",
    code: "MN 277",
    profile:
      "4 saved papers (92 questions), 23 per paper: 45% multiple choice (1 mark), 34% short answer (1-2 marks), 22% theory (10 marks).",
    mc: "2, 4 or 5 options: ore-deposit associations, exploration methods, magmatic and hydrothermal processes; many true/false statements and fill-in-the-blank items.",
    sa: "List five factors that form an ore deposit, name a grade or definition (mill head grade, enrichment factor), or complete a blank; 1-2 marks.",
    theory:
      "10 marks: make an idealized sketch of the geology of a named mine, or judge how a deposit formed and justify it.",
    focus:
      "Ore deposits, magmatic and hydrothermal processes, mineral economics, geological, geochemical and geophysical exploration, mining and concentration terms, Ghanaian deposits such as Damang and Tarkwa.",
  },
  {
    name: "Electrical Engineering Drawing",
    code: "EL 171",
    profile:
      "3 saved papers (96 questions), 21-38 per paper: 91% multiple choice (1 mark), 9% theory (10 marks).",
    mc: "4 options and many true/false-style statements on single-line, schematic, wiring, block and layout diagrams, symbols, machine drawings, equipment rating and NEC codes; some refer to a figure.",
    theory:
      "10 marks: justify how a d.c. compound motor behaves when run as a generator without rewiring (cumulative or differential), using the field and armature connections.",
    focus:
      "Electrical drawings and standards: single-line, schematic and wiring diagrams, symbols, block and layout diagrams, distribution systems, machine drawings, standard codes such as the NEC.",
  },
  {
    name: "Electrical Machines",
    profile:
      "3 saved papers (62 questions), 20-21 per paper: 90% multiple choice (1 mark), 10% theory (10 marks).",
    mc: "4 options: short d.c. machine calculations (induced emf, current, speed change), parts (armature, commutator, brushes, field winding) and true/false-style statements on losses and build-up.",
    theory:
      "10 marks: explain a condition or design choice, such as why a d.c. shunt generator can run short-circuited while a series generator cannot.",
    focus:
      "D.c. generators and motors, armature, field poles, commutator, emf and torque equations, shunt and series machines, losses, efficiency and cooling, with some a.c. machine basics.",
  },
  {
    name: "Electronics and Instrumentation",
    code: "RN 275",
    profile:
      "5 saved papers (101 questions), 20-21 per paper: 83% multiple choice (1 mark), 17% short answer (1 mark).",
    mc: "4 options and many 2-option true/false statements on units and standards, errors, meters, bridges, potentiometers, transducers, noise and data acquisition; some 'which method' items.",
    sa: "Explain a concept in a few sentences (modulation and demodulation, a bridge method) for 1 mark.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and standard measurement explanations.",
    focus:
      "Measurement and instrumentation: units and standards, systematic and random errors, loading, voltmeter, ammeter, wattmeter, ohmmeter, Wheatstone bridge, potentiometer, transducers, signal conditioning, noise, data acquisition.",
  },
  {
    name: "Elements of Mining",
    code: "MN 171",
    profile:
      "3 saved papers (69 questions), 23 per paper: 54% multiple choice (1 mark), 9% short answer (2 marks), 38% theory (10 marks).",
    mc: "4 options: mostly true/false-style statements and definitions on opening-up, stoping, blasting, support, ventilation and rock properties.",
    sa: "State three disadvantages of surface mining, or name the Ghanaian safety regulation; 2 marks.",
    theory:
      "10 marks: explain underground stoping terms (underhand, overhand, outby, inby), or describe a method of opening up an ore deposit using a labelled sketch.",
    focus:
      "Opening-up of deposits, shaft and adit layout, underground and surface mining methods, rock properties (strength, porosity, abrasiveness), blasting and explosives, support and ventilation.",
  },
  {
    name: "Environmental Management",
    code: "CE 365",
    profile:
      "3 saved papers (66 questions), 22 per paper: 68% multiple choice (1 mark), 26% short answer (2 marks), 6% theory (10 marks).",
    mc: "4 or 5 options: true/false-style statements on pollutants, lapse rates, dust and gas limits, plus fill-in-the-blank and 'which' items.",
    sa: "Fill blanks or list items with a stated mark value: dust measurement units, harmful effect of blackdamp, classification of pollutants (2 marks).",
    theory:
      "10 marks: give useful physical properties of gases, or explain two mechanisms to limit emissions, with a short explanation each.",
    focus:
      "Air pollutants (carbon monoxide, dust, gases), sources, effects and control, mine and industrial emissions, lapse rates, TLV and layering number, water and waste management, greenhouse gases, environmental laws.",
  },
  {
    name: "Field Mapping - Geology and Geophysics",
    code: "GL 373",
    profile:
      "7 saved papers (134 questions), 13-24 per paper: 66% short answer (1 mark), 20% multiple choice (1 mark), 13% theory (10 marks).",
    mc: "4 options: magnetic properties, Earth's field and map or structural measurements; some true/false-style statements.",
    sa: "Define a term or classify a material (water as diamagnetic), or do a one-step calculation: susceptibility, relative permeability, magnetic induction (1 mark).",
    theory:
      "10 marks: explain terms such as magnetic intensity, give their SI units, or explain an anomaly or the behaviour of a class of magnetic material with a sketch.",
    focus:
      "Diamagnetism, paramagnetism, ferromagnetism, susceptibility, permeability, magnetisation, magnetic flux, retentivity and coercivity, Earth's field, magnetic surveying, map reading and structural measurements. Use SI units.",
  },
  {
    name: "Fluid Mechanics",
    profile:
      "40 saved papers (801 questions), 11-24 per paper: 86% multiple choice (1 mark), 10% short answer (1-2 marks), 3% theory (10 marks), 1% true/false (1 mark).",
    mc: "4 options: definitions, property relations, flow and pressure concepts, plus short calculations; some true/false-style statements and small numeric options.",
    sa: "Fill-in-the-blank relation, or a short numerical item: dynamic viscosity, pressure, velocity or flow rate with units (1-2 marks).",
    theory:
      "10 marks: derive an expression (for example the position of zero shear stress) or solve a cylinder-and-pipe or boundary-layer problem, sometimes with a figure; the answer is a formula or value with units.",
    focus:
      "Fluid properties, viscosity, pressure and manometry, hydrostatic forces, continuity, Bernoulli, laminar flow, pipes and boundary layers. Use g = 9.81 m/s² and water density 1000 kg/m³.",
  },
  {
    name: "Gathering and Transportation of Oil and Gas",
    profile:
      "3 saved papers (61 questions), 20-21 per paper: 100% multiple choice (1 mark).",
    mc: "Mostly 4 options: what an item stands for or does (SCADA, pigging, BS&W, cathodic protection, coatings), equipment purpose and operating practice on pipelines and gathering systems.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short equipment and practice explanations.",
    focus:
      "Surface production facilities: pipelines and gathering systems, flow assurance, corrosion and coating, pigging, storage types (above ground, salt cavern, depleted reservoir), SCADA, separation and measurement.",
  },
  {
    name: "General Psychology",
    code: "PE 251",
    profile:
      "7 saved papers (155 questions), 22-23 per paper: 94% multiple choice (1 mark), 6% short answer (1-2 marks).",
    mc: "4 options: definitions, schools of thought (Freud, behaviourism, humanism), personality types, development, motivation, memory and learning; many fill-in-the-blank stems and some 'except' items.",
    sa: "Name the theorist, personality type or principle that fits a description (Type A, cephalocaudal principle); 1-2 marks.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short explanations of standard concepts.",
    focus:
      "Meaning and roots of psychology, schools of thought, personality types and traits, developmental stages and principles, motivation, emotion, memory and learning. Keep answers at introductory level.",
  },
  {
    name: "Geographical Information Systems",
    code: "ES 455",
    profile:
      "3 saved papers (56 questions), 18-19 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: GIS components, spatial and non-spatial data, raster and vector models, projections and UTM zones, data capture, topology, spatial analysis and applications; many 'which' and 'NOT true' forms.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short definitions and analysis-method explanations.",
    focus:
      "GIS fundamentals, spatial data models, coordinate systems, map projections and UTM zones, topology, overlay, buffering, interpolation, database concepts and GIS applications.",
  },
  {
    name: "Geology of Ghana",
    code: "ES 259",
    profile:
      "10 saved papers (236 questions), 23-24 per paper: 50% multiple choice (1 mark), 36% short answer (1-2 marks), 14% theory (10 marks).",
    mc: "Mostly true/false-style statements and 4-option recall on rock units, ages, granitoids and structures of Ghana and the Birimian, Tarkwaian, Voltaian and Dahomeyan systems.",
    sa: "List the geological units of a system from oldest to youngest, name an age or formation, or give a short definition; 1-2 marks.",
    theory:
      "10 marks: write the stratigraphy of a series and explain its oldest member, or describe a named unit such as the Tarkwa Phyllite.",
    focus:
      "Birimian Supergroup and its volcanic belts and sedimentary basins, Dahomeyan, Tarkwaian, Sekondi Series, Voltaian, Kwahu and Buem groups, Togo series, Bongo granite, cratons, gold and manganese.",
  },
  {
    name: "Heat and Mass Transfer",
    profile:
      "5 saved papers (98 questions), 10-23 per paper: 90% multiple choice (1 mark), 10% theory (1 mark in the stored list).",
    mc: "4 options: definitions, units, laws and everyday examples of conduction, convection and radiation (emissivity, absorptivity, black-body radiation, heat exchangers).",
    theory:
      "10 marks: recommend natural or forced convection for a stated constraint and justify it, or state and explain a law of heat transfer.",
    focus:
      "Fourier's law, thermal conductivity and units, Newton's law of cooling, Stefan-Boltzmann law, black-body and emissivity, absorptivity and reflectivity, parallel and counter-flow heat exchangers, mass transfer basics.",
  },
  {
    name: "Information and Cyber Security",
    profile:
      "4 saved papers (102 questions), 23-31 per paper: 95% multiple choice (1 mark), 5% short answer (2 marks).",
    mc: "4 options: threats and attacks (phishing, dictionary and brute-force attacks, Wi-Fi tools), passwords and cookies, network security, the deep and dark web, incident response and security controls; many fill-in-the-blank and 'which is not' items.",
    sa: "Choose-two scenario on the Cyber Kill Chain or incident response (two actions that block exploitation); 2 marks.",
    focus:
      "Information security threats and attacks, authentication and passwords, network security, deep and dark web, cookies, incident response, policies and controls, security tools and standard security vocabulary.",
  },
  {
    name: "Inorganic Chemistry",
    code: "CH 171",
    profile:
      "6 saved papers (130 questions), 18-25 per paper: 66% multiple choice (1 mark), 34% short answer (1 mark).",
    mc: "4 options: periodic trends, bonding and structure, reactions of acids, bases and salts, redox and descriptive chemistry; many 'which' items with compound names or formulas.",
    sa: "Short answer: hybridization, formula, colour, product of a reaction, or a one-step calculation; 1 mark.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short explanations of trends and reactions.",
    focus:
      "Periodic table groups, blocks and trends, atomic structure, chemical bonding, moles and molar mass, reactions of acids, bases and salts, redox, solutions and concentration. Use standard IUPAC names and periodic-table facts.",
  },
  {
    name: "Intermediate Microeconomics",
    code: "EC 277",
    profile:
      "8 saved papers (168 questions), 15-26 per paper: 92% multiple choice (1 mark), 2% short answer (1 mark), 7% theory (10 marks).",
    mc: "4 options: consumer and producer theory, demand and elasticity, costs, perfect competition, monopoly, monopolistic competition and factor markets; some 'except' and short scenario items.",
    sa: "One-step profit or output calculation from a given demand function and cost figures; 1 mark.",
    theory:
      "10 marks: with the aid of graphs, explain competitive supply, shutdown and break-even points and long-run equilibrium, or derive an income-consumption curve.",
    focus:
      "Consumer theory, demand and elasticity, production and cost, perfect competition, monopoly, monopolistic competition, factor markets and welfare. Give functions such as P = 200 - Q in the stem.",
  },
  {
    name: "Introduction to Computer Programming",
    code: "CE 163",
    profile:
      "6 saved papers (124 questions), 18-28 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: Python and C++ basics: valid identifiers, data types, operators, keywords, declarations, output of short code snippets, syntax errors and object-oriented ideas. Many options differ by one keyword or value.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on code reading or a short program task.",
    focus:
      "Python and C++: data types and mutability, operators, selection, loops, functions, arrays, strings, syntax errors and program output. Keep the code consistent with the language shown in the material.",
  },
  {
    name: "Introduction to Computer Science & Engineering",
    code: "CE 171",
    profile:
      "5 saved papers (117 questions), 22-24 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: computer hardware and software, memory units, input and output devices, keyboard shortcuts, operating-system features, Word, Excel and PowerPoint commands, and basic networking; many fill-in-the-blank and true/false-style items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short definitions and lists of standard tools.",
    focus:
      "First-year computer literacy: CPU, memory, devices, mobile computers, shortcuts (Ctrl keys), Microsoft Office features (slide, worksheet, cell, format painter), files and networks.",
  },
  {
    name: "Introduction to Computing",
    code: "PE 159",
    profile:
      "16 saved papers (379 questions), 23-24 per paper: 85% multiple choice (1 mark), 13% short answer (1-2 marks), 2% theory (10 marks).",
    mc: "4 options: computer parts, input and output devices, memory units, software types, operating-system basics, the internet, word processing, spreadsheets and file handling; many fill-in-the-blank stems.",
    sa: "Give the full name of an abbreviation, a term for a described process, or a device type (1-2 marks).",
    theory:
      "10 marks: name five components of a data communication system, or define and explain a computer network.",
    focus:
      "Standard computing terms: hardware, software, input and output devices, memory, operating systems, Microsoft Office, the internet and networks. Avoid advanced programming content.",
  },
  {
    name: "Introduction to Engineering Technology",
    code: "MC 171",
    profile:
      "5 saved papers (124 questions), 23-27 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: engineering materials, stress and strain, bolts and threads (taper, locking, cotter, Allen), fatigue and endurance limit, stiffness, bearing stress, fits and tolerances, and workshop practice. Options give standard values, ratios or material names.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on practical engineering facts, not derivations.",
    focus:
      "Standard engineering-technology facts: bolts and fasteners, springs, ropes, materials, stress and strain, fatigue, tolerances and fits. Test shop-floor knowledge rather than derivations.",
  },
  {
    name: "Introduction to Mining",
    code: "GL 261",
    profile:
      "3 saved papers (77 questions), 20-36 per paper: 47% multiple choice (1 mark), 32% theory (10 marks), 21% short answer (1-2 marks).",
    mc: "4 options: true/false-style statements and 'except' items on surface and underground mining, reserves and resources, cutoff grade, benches, adits and shafts.",
    sa: "Describe the difference between hanging wall and footwall with a sketch, or define a mining term; 1-2 marks.",
    theory:
      "10 marks: explain the difference between inferred, indicated and measured resources using confidence levels, or explain ore extraction in a named Ghanaian surface mine in about 150 words.",
    focus:
      "Prospecting and exploration, resource and reserve classes, surface and underground mining, open-pit benches, slope angles, adits, shafts, declines, unit operations, equipment, mine planning, hanging wall and footwall. Ask for sketches where useful.",
  },
  {
    name: "Land Economics",
    profile:
      "3 saved papers (60 questions), 20 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: land as a resource, tenure and rights, land rent, von Thunen location theory, highest and best use, land use feasibility, comparative advantage and land markets; many 'which' and 'except' items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and theory statements.",
    focus:
      "Land as a resource, land tenure and rights, theory of rent, von Thunen, highest and best use, land use feasibility, comparative advantage, land markets, Ghanaian land policy and institutions.",
  },
  {
    name: "Land Information Systems",
    profile:
      "3 saved papers (60 questions), 20 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: cadastre types (fiscal, legal, multipurpose), land administration, analogue and digital LIS, databases and DBMS, spatial data, surveying and mapping, implementation and Ghana's land agencies; some 'not true' items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and component roles.",
    focus:
      "Land information systems: purpose, cadastre classes, land administration functions, file-based and database systems, spatial data, surveying and mapping, implementation, Ghana's land sector agencies.",
  },
  {
    name: "Land Surveying",
    profile:
      "3 saved papers (56 questions), 18-19 per paper: 61% multiple choice (1 mark), 23% theory (10 marks), 16% short answer (1 mark).",
    mc: "Mostly true/false-style statements on survey instruments (GPS, level, tape, compass), tolerances, traverses and practical work, with a few 4-option items.",
    sa: "Fill-in identity or definition: sum of backsight minus foresight, rise and fall, misclose and reduced levels (1 mark).",
    theory:
      "10 marks: describe the grid method for the area of an irregular boundary and how to improve its accuracy, or explain how to plot a profile survey on stated scales with all labels.",
    focus:
      "Survey instruments, levelling, traverse, coordinates, errors and tolerances, grid method for area, profile plotting, reduced levels and chainage, practical field work. Ask for scales and labels where relevant.",
  },
  {
    name: "Linear Algebra",
    code: "CE 169",
    profile:
      "4 saved papers (99 questions), 24-25 per paper: 54% multiple choice (1 mark), 38% short answer (2 marks), 8% theory (10 marks).",
    mc: "4 options: complex-number arithmetic, matrices and determinants, eigenvalues, vector spaces and transformations; most items are short calculations with a value or expression as the answer.",
    sa: "Define a matrix or term (skew-symmetric), or evaluate a complex expression in Cartesian form; 2 marks.",
    theory:
      "10 marks: find all eigenvectors of a given matrix showing the characteristic equation, or find roots and show them on an Argand diagram.",
    focus:
      "Complex numbers and Argand diagrams, matrices and determinants, systems of linear equations, eigenvalues and eigenvectors, vector spaces, transformations. Keep arithmetic exact.",
  },
  {
    name: "Linear Electronics",
    code: "EL 275",
    profile:
      "5 saved papers (89 questions), 10-22 per paper: 90% multiple choice (1 mark), 10% short answer (1 mark).",
    mc: "4 options and many 2-option true/false statements on diodes, rectifiers, op-amps, feedback, oscillators, filters, power amplifiers and bridge circuits; some ask for a gain, roll-off or pin function.",
    sa: "Differentiate two concepts or explain a condition in a few lines (harmonic versus relaxation oscillator); 1 mark.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on comparisons and short explanations.",
    focus:
      "Diodes, rectifiers, BJT and FET transistors, op-amps and amplifiers, feedback, oscillators and the Barkhausen criterion, active filters, power amplifiers, bridge circuits. Give a circuit diagram when the item refers to one.",
  },
  {
    name: "Logic and Critical Thinking",
    profile:
      "3 saved papers (61 questions), 20-21 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: critical thinking and logic definitions, Paul-Elder framework, reasoning and argument, fallacies, evidence and credibility; many 'which of the following' and 'NOT' items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short definitions and evaluations of a claim.",
    focus:
      "Critical thinking, reasoning, premises and conclusions, fallacies, evidence and credibility (surveys, expert claims), the Paul-Elder framework, intellectual traits. The key is the most precise definition.",
  },
  {
    name: "Manufacturing Technology",
    profile:
      "3 saved papers (52 questions), 12-25 per paper: 46% multiple choice (1 mark), 13% short answer (2 marks), 40% theory (mostly 1 mark, some 10 marks).",
    mc: "4 options: machine tools, lathe and milling operations, cutting tools, reamers, vernier principle and workshop materials; some fill-in-the-blank and 'except' items.",
    sa: "Name three features that make a machining centre unique, or list types or steps; 2 marks.",
    theory:
      "10 marks: briefly describe a machining centre, or calculate the indexing for a part divided into a stated number of equal parts using Brown and Sharpe plates.",
    focus:
      "Milling operations, lathe machines and operations, drilling, cutting tools and flutes, welding, indexing heads and plates, CNC program steps, manufacturing materials.",
  },
  {
    name: "Mathematical Analysis",
    profile:
      "9 saved papers (213 questions), 23-24 per paper: 67% multiple choice (1 mark), 25% theory (10 marks), 8% short answer (2 marks).",
    mc: "4 options: convergence or divergence of a given series, properties of sequences, and definitions; many stems are a series or formula followed by 'converges' or 'diverges'.",
    sa: "Short calculation: the first terms of a Taylor series, or verify the mean value theorem for a given function (2 marks).",
    theory:
      "10 marks: state two theorems of power series, differentiate conditional and absolute convergence, or prove a result with steps.",
    focus:
      "Sequences and series: convergence tests, monotone and bounded sequences, comparison, ratio and root tests, power series, Taylor and Maclaurin series, radius and interval of convergence, uniform convergence. Answers need steps.",
  },
  {
    name: "Mathematical Methods",
    code: "PE 255",
    profile:
      "5 saved papers (130 questions), 26 per paper: 59% multiple choice (1 mark), 22% theory (10 marks), 19% short answer (1-2 marks).",
    mc: "4 options: form or method of a differential equation, Laplace and inverse transforms, Gamma and Beta functions, and matrix ideas; options are short formulas.",
    sa: "Write a standard formula or condition (integrating factor of a linear equation, difference between initial and boundary value problems); 1-2 marks.",
    theory:
      "10 marks: solve an exact or separable differential equation with an initial condition, or evaluate Gamma expressions using the recursion formula, showing the steps.",
    focus:
      "First-order and linear differential equations, separable and exact equations, integrating factors, Laplace and inverse transforms, series solutions, Gamma and Beta functions, vectors and matrices.",
  },
  {
    name: "Mineral Processing and Analysis",
    code: "MN 279",
    profile:
      "4 saved papers (95 questions), 20-28 per paper: 91% multiple choice (1 mark), 9% short answer (1 mark).",
    mc: "Mostly 4-option true/false-style statements (about 45%) on crushing, grinding, screening, classification, cyclones, jigs, magnetic and electrostatic separation and sampling; some 'except' items.",
    sa: "List advantages or state a short explanation (dry and wet grinding); 1 mark.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on equipment description and comparisons.",
    focus:
      "Comminution and separation: crushing, grinding, screening, classification, hindered settling, cyclones, jigs, magnetic and electrostatic separation, flotation, sampling and dewatering.",
  },
  {
    name: "Mineralogy and Petrology",
    profile:
      "4 saved papers (84 questions), 21 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: Earth's layers, igneous, sedimentary and metamorphic rocks and their formation, minerals and properties, the rock cycle, textures and plate tectonics; many 'which of the following' items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on standard rock and mineral descriptions.",
    focus:
      "Earth's layers, S-waves and the outer core, igneous, sedimentary and metamorphic rocks, magma assimilation, mineral properties, rock cycle, textures, structures and plate tectonics.",
  },
  {
    name: "Numerical Methods",
    profile:
      "4 saved papers (83 questions), 20-21 per paper: 47% short answer (1-2 marks), 28% multiple choice (1 mark), 25% theory (10 marks).",
    mc: "4 options: error types, root-finding ideas (bisection, false position, secant, Newton-Raphson), convergence and diagonal dominance; one-step calculations with a numerical answer.",
    sa: "Solve an equation or linear system by a named iterative method with a given initial guess and stopping criterion, then state the values (1-2 marks).",
    theory:
      "10 marks: solve a linear system by Gauss elimination with partial pivoting, or fit a curve to process data and state the constants.",
    focus:
      "Errors (truncation, round-off, inherent, relative, absolute), root finding, interpolation, Gauss elimination and Gauss-Seidel, Jacobi, diagonal dominance, numerical integration and differential equations. Give the equation and tolerance in the stem.",
  },
  {
    name: "Operating Systems",
    code: "CE 375",
    profile:
      "3 saved papers (54 questions), 18 per paper: 72% multiple choice (1 mark), 15% short answer (2 marks), 13% theory (10 marks).",
    mc: "4 options: OS roles and services, processes and threads, memory and file systems, I/O, networking basics, the internet, and abbreviations (DNS, TCP, URI, URL); some true/false-style statements and 'except' items.",
    sa: "Give the full form of abbreviations (GPS, DNS) or a short definition; 2 marks.",
    theory:
      "10 marks: define an operating system and list its services, or differentiate two concepts (such as a search engine and a search portal) with marks.",
    focus:
      "Operating-system roles and services, processes and threads, memory management, file systems, device management, networking, internet and World Wide Web, abbreviations. State marks per part when a question has parts.",
  },
  {
    name: "Organic Chemistry",
    code: "PE 257",
    profile:
      "10 saved papers (243 questions), 24-25 per paper: 97% multiple choice (1 mark), 2% theory (10 marks), 1% short answer (1 mark).",
    mc: "4 options: functional groups, alkanes, alkenes and alkynes, isomerism, nomenclature, bond types, orbital and physical properties, and reaction products; many 'which of the following' and 'except' items.",
    sa: "Write equations for a stated synthesis route or show product structures; 1 mark.",
    theory:
      "10 marks: compare pairs of isomers (boiling point, stability) and explain the reason, or compare a list of compounds by a named property.",
    focus:
      "Functional groups, alkanes, alkenes and alkynes, cis/trans and structural isomerism, IUPAC nomenclature, nucleophiles, bond types, orbital hybridization and reaction classes. Use standard structural formulas and names.",
  },
  {
    name: "Physical and Analytical Chemistry",
    profile:
      "5 saved papers (123 questions), 24-25 per paper: 58% multiple choice (1 mark), 37% short answer (1-2 marks), 5% theory (10 marks).",
    mc: "4 options: atomic structure, quantum numbers, electron configuration, stoichiometry, gases, thermochemistry and acid-base concepts; many fill-in-the-blank stems and short calculations.",
    sa: "Short definition or term, or a one-step calculation from given data (enthalpy, concentration, cell potential); 1-2 marks.",
    theory:
      "10 marks: calculate ΔG° from standard formation values, or define terms such as mole fraction, molarity and molality with their formulas.",
    focus:
      "Atomic structure and quantum numbers, stoichiometry, gases, thermochemistry (ΔG°, ΔH°), solutions and solubility, gravimetric analysis, errors and uncertainty, acid-base equilibria. Give data tables in the stem.",
  },
  {
    name: "Physical and Structural Geology",
    code: "PE 161",
    profile:
      "7 saved papers (167 questions), 23-24 per paper: 69% multiple choice (1 mark), 28% short answer (1-2 marks), 4% theory (10 marks).",
    mc: "4 or 5 options: rocks and minerals, plate boundaries, faults, folds, unconformities, metamorphism, the rock cycle and structural terms (strike, dip, syncline, anticline); some statements written as True/False inside the stem.",
    sa: "Fill-in-the-blank definition, short explanation of a process (why rainwater dissolves carbonate rock), or a one-step value such as metamorphic temperature; 1-2 marks.",
    theory:
      "10 marks: describe how igneous, sedimentary and metamorphic rocks form and sketch the rock cycle, or give evidence of the Earth's internal heat with marks per part.",
    focus:
      "Minerals, igneous, sedimentary and metamorphic rocks, magma, plate tectonics, faults, folds, foliation, metamorphism, rock cycle, groundwater, internal heat. Use precise geological terms.",
  },
  {
    name: "Physical Chemistry",
    profile:
      "4 saved papers (91 questions), 17-29 per paper: 92% multiple choice (1 mark), 8% short answer (2 marks).",
    mc: "4 options: thermodynamics and related topics: system and surroundings, state functions, enthalpy, entropy, free energy, thermochemistry, gases, solutions and spontaneity; some true/false-style statements and simple numerical items.",
    sa: "One-line fact or example (a Ghanaian diamond deposit, an anhydride use) for 2 marks.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and standard explanations.",
    focus:
      "Thermodynamics: internal energy, cyclic processes, Hess's law, enthalpy of neutralisation and combustion, entropy, free energy, spontaneous reactions, phase and chemical equilibrium. Calculate only from data in the material.",
  },
  {
    name: "Principles of Economics",
    profile:
      "10 saved papers (241 questions), 21-28 per paper: 93% multiple choice (1 mark), 7% theory (stored as 1 mark).",
    mc: "4 options: scarcity, demand and supply, elasticity, consumer choice, market structures, national income and policy; many short scenarios (a farmer expects the price of soyabeans to rise) and some figure-based items.",
    theory:
      "Short notes with marks per part: contents of a research proposal (objectives, setting, data analysis), or definitions such as primary and secondary data.",
    focus:
      "Micro and macro concepts: scarcity, production possibilities frontier, demand and supply, elasticity, market structures, national income, government policy and research terms. Avoid numerical derivation unless the material gives the model.",
  },
  {
    name: "Principles of Management",
    profile:
      "4 saved papers (95 questions), 23-24 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: mostly fill-in-the-blank definitions (about 90%) on management functions, authority, delegation, span of control, leadership and writers (Taylor, Fayol); options are single terms or names.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions and short notes on management functions.",
    focus:
      "Management definitions, classical and modern writers (Taylor, Fayol, Drucker, Mintzberg), planning, organising, leading, controlling, authority, delegation, span of control, decision making, organisational structures.",
  },
  {
    name: "Principles of Natural Gas Engineering",
    profile:
      "3 saved papers (72 questions), 19-27 per paper: 100% multiple choice (1 mark).",
    mc: "5 options in most items (some 2-option true/false statements and a few 4-option items): gas origins and reservoirs, properties, phase behaviour, hydrates, storage, processing and transport; many statements ask which is true or false.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on standard gas-engineering facts.",
    focus:
      "Natural gas origins and reservoir types (conventional, coal-bed methane, shale, tight gas), gas properties (density, behaviour), phase behaviour, hydrates, storage, processing, transportation, environmental points.",
  },
  {
    name: "Principles of Thermodynamics",
    code: "EL 267",
    profile:
      "17 saved papers (425 questions), 25 per paper: 87% multiple choice (1 mark), 10% theory (10 marks), 3% short answer (1-2 marks).",
    mc: "4 or 5 options: definitions and laws, gas properties, work and heat, cycles and engines, plus short calculations (mass, volume, spring energy); options are values with units or short statements.",
    sa: "One-step calculation such as half-life, torque or shaft power with units (1-2 marks).",
    theory:
      "10 marks: derive an integrated rate law, or solve a piston-cylinder or gas-process problem in parts (temperatures, work, heat).",
    focus:
      "Gas laws, closed-system processes, work and heat, internal energy, enthalpy, steam tables, Carnot and Rankine cycles, heat engines, reaction kinetics where the material covers it. Use property data in the stem.",
  },
  {
    name: "Probability and Statistics II",
    profile:
      "4 saved papers (95 questions), 23-24 per paper: 85% multiple choice (1 mark), 9% short answer (2 marks), 5% theory (10 marks).",
    mc: "4 options (some 5): expected value from a payoff table, probability from a distribution (binomial, Poisson, exponential, normal), conditional probability and generating functions; stems use coins, dice, urns and disease samples.",
    sa: "Define a term such as independent events in one or two sentences (2 marks).",
    theory:
      "10 marks: find a probability with the binomial distribution for a stated sample, or derive the generating function for a described coin game.",
    focus:
      "Events, mutually exclusive and independent events, conditional probability, random variables, binomial, Poisson, normal and exponential distributions, expectation, variance, moment-generating functions, sampling and estimation. Give the data in the stem.",
  },
  {
    name: "Procedural Programming with C++",
    code: "EC 261",
    profile:
      "5 saved papers (114 questions), 16-27 per paper: 57% multiple choice (1 mark), 39% short answer (1 mark), 4% theory (10 marks).",
    mc: "4 options: data types, cin and cout, loops, functions, arrays, exception order, preprocessor directives and code output; options include keywords, values or snippets.",
    sa: "Write a complete short program or the code segment for a stated task (parking charges, temperature conversion, airtime voucher); 1 mark.",
    theory:
      "10 marks: explain or debug a code idea, for example why two functions cannot be overloaded by return type alone, or give a short program.",
    focus:
      "C++ basics: data types and ranges, input and output, selection and loops, functions and return values, arrays, strings, exceptions, file processing. Ask for C++ code consistent with the material.",
  },
  {
    name: "Programming in Labview",
    code: "EL 273",
    profile:
      "5 saved papers (99 questions), 13-25 per paper: 100% multiple choice (1 mark).",
    mc: "Many 2-option true/false statements and some 4-option items on the front panel and block diagram, controls and indicators, terminals, wire colours and data types, loops, arrays, clusters, file I/O and functions.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short LabVIEW explanations.",
    focus:
      "LabVIEW's visual dataflow model: front panel, block diagram, icon pane, connector pane, Boolean and numeric wires, tunnels, Case and loop structures, Format Into File and spreadsheet functions. Do not ask about text-based code.",
  },
  {
    name: "Real Analysis",
    code: "MA 273",
    profile:
      "3 saved papers (55 questions), 10-23 per paper: 98% multiple choice (1 mark), 2% short answer (1 mark).",
    mc: "4 options: metric spaces, real numbers, bounds, sequences and series, limits, continuity and uniform convergence; many true/false-style statements and 'choose the false statement' items, some with formulas.",
    sa: "Show a property of a given metric or set, such as an open ball in the Euclidean metric on R² (1 mark).",
    theory:
      "No theory items appear in the saved papers; any written item should stay on definitions, tests and counterexamples.",
    focus:
      "Metric spaces, real numbers, sets and bounds, sequences and series, limits, continuity, differentiability and uniform convergence. Keep tests of convergence and continuity rigorous, with counterexamples.",
  },
  {
    name: "Research Methods and Ethics",
    profile:
      "9 saved papers (230 questions), 10-44 per paper: 88% multiple choice (1 mark), 6% theory (mostly 1 mark, some 10 marks), 4% true/false (1 mark), 2% short answer (2 marks).",
    mc: "4 options: research design, literature review, sampling, instruments, referencing and ethics (honesty, meta-ethics, normative and descriptive ethics, resolving dilemmas); many 'which' and 'except' items.",
    tf: "Single claims about ethics, morality, law and religion as standards of conduct.",
    sa: "List five tools of ethical thinking or name steps in a short item (2 marks).",
    theory:
      "10 marks: enumerate and explain the steps of a good literature review, or state and explain two trends in the ethics of scientific research.",
    focus:
      "Research design, literature review, sampling, data collection instruments, referencing, research proposals, ethics in science, meta-ethics, normative and descriptive ethics, ethical dilemma processes (Fox, DeMarco, Heinkes).",
  },
  {
    name: "Risk Management",
    code: "ES 371",
    profile:
      "3 saved papers (72 questions), 21-26 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: risk assessment (qualitative and quantitative), threats and vulnerabilities, controls, incident response sequence, business continuity, reporting categories and timetables (US-CERT, CAT levels); many 'which' and 'except' scenario items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short definitions and response steps.",
    focus:
      "Risk concepts, assessment methodology, threats and vulnerabilities, controls, incident response and handling, reporting timeframes and categories, business continuity, security policies, evidence and resources.",
  },
  {
    name: "Strength of Materials II",
    code: "MC 277",
    profile:
      "3 saved papers (55 questions), 18-19 per paper: 38% multiple choice (1 mark), 38% short answer (1-2 marks), 24% theory (mostly 1 mark, some 10 marks).",
    mc: "4 or 5 options: statements and short items on beams, struts, stress, strain, polar moment of inertia, shear stress and elastic properties.",
    sa: "Two-part numerical item with a figure (normal and shear stress at a point), or fill-in blanks on fatigue failure; 1-2 marks.",
    theory:
      "10 marks: state Rankine's formula for struts and explain its validity, or define axial stiffness and torsional flexibility with units.",
    focus:
      "Beams, struts and columns: bending and shear stress, section modulus, shape factor, moment of resistance, slenderness ratio, eccentric loading, buckling, strain energy, design limits, fatigue. Show units and use data in the stem.",
  },
  {
    name: "Technical Drawing",
    code: "PE 155",
    profile:
      "42 saved papers (1,030 questions), 24-25 per paper: 99% multiple choice (1 mark), 1% theory (10 marks).",
    mc: "4 options: drawing-board tools, set squares, pencil grades, scales, plane geometry, orthographic and isometric projection, dimensioning and line types. Many are fill-in-the-blank sentence completions and a few are true/false style.",
    theory:
      "10 marks: describe the steps to construct a named view or regular polygon in millimetres with first-angle projection, or explain a locus traced by a rolling circle. The answer is a method in steps.",
    focus:
      "Drawing board and equipment, scales (plain scale of feet and inches), angles, polygons, circles and tangent arcs, loci, orthographic and isometric projection, first-angle projection, dimensioning. Use exact drawing terms and millimetres.",
  },
  {
    name: "Urban Planning",
    code: "GM 473",
    profile:
      "3 saved papers (74 questions), 24-25 per paper: 100% multiple choice (1 mark).",
    mc: "4 options: purpose of planning, types of plans (comprehensive, structure, local, district), zoning, land use, housing, urban growth, decentralised planning in Ghana and planning institutions; many 'not a feature' and 'except' items.",
    theory:
      "No theory items appear in the saved papers; any written item should stay on short explanations of plan types and process.",
    focus:
      "Urban planning principles and history, plan implementation matrix, planning vision, zoning, housing, urban growth, decentralised planning in Ghana, planning institutions and public participation.",
  },
  {
    name: "Workshop Technology and Practice (L200)",
    code: "EL 271",
    profile:
      "3 saved papers (63 questions), 19-22 per paper: 62% short answer (1 mark), 27% multiple choice (1 mark), 11% theory (10 marks).",
    mc: "5 options, often 'odd one out', 'not an objective' or 'not true' on metrology, gauges, patterns, machining and welding.",
    sa: "Mostly fill-in-the-blank statements and short lists or definitions: drill material, welding classification, gauges, fits and tolerances (1 mark).",
    theory:
      "10 marks: state classifications with examples (electrical materials), or explain steps to take before working on electrical equipment (6 marks).",
    focus:
      "Workshop materials and processes: limit, snap and feeler gauges, fits and tolerances, marking out, bench work, lathe and milling, drilling, welding, electrical materials and cables, workshop safety. State marks per part when a question has parts.",
  },
];
