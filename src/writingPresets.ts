export type WritingGroup = 'Improve your draft' | 'Write from a topic' | 'Explain'
export type WritingPreset = {
  label: string
  group: WritingGroup
  /** Replaces the draft with the result and offers Undo. Other presets only add to Results. */
  replaces?: boolean
  instruction: string
}

const keep = 'Keep the meaning, facts and names. Do not add new facts.'
export const writingPresets: WritingPreset[] = [
  { label: 'Rewrite', group: 'Improve your draft', replaces: true, instruction: `Rewrite the text in clear, natural English. ${keep}` },
  { label: 'Shorten', group: 'Improve your draft', replaces: true, instruction: `Make the text about half as long. ${keep}` },
  { label: 'Expand', group: 'Improve your draft', replaces: true, instruction: 'Expand the text with short explanations of the points it already makes. Keep its meaning.' },
  { label: 'Fix grammar', group: 'Improve your draft', replaces: true, instruction: 'Correct the spelling, grammar and punctuation. Change nothing else.' },
  { label: 'Improve essay', group: 'Improve your draft', replaces: true, instruction: `Improve this essay or report: clearer sentences, better paragraph order and smooth links between ideas. ${keep}` },
  { label: 'Academic tone', group: 'Improve your draft', replaces: true, instruction: `Rewrite the text in a formal academic tone suitable for a college report. Avoid contractions. ${keep}` },
  { label: 'Professional tone', group: 'Improve your draft', replaces: true, instruction: `Rewrite the text in a polite, professional tone suitable for work. ${keep}` },
  { label: 'Casual tone', group: 'Improve your draft', replaces: true, instruction: `Rewrite the text in a friendly, casual tone, as if speaking to a classmate. ${keep}` },
  { label: 'Outline', group: 'Write from a topic', instruction: 'Write a numbered outline for this topic or draft, with short sub-points.' },
  { label: 'Paragraph', group: 'Write from a topic', instruction: 'Write one clear paragraph of 100 to 150 words on this topic for a college student.' },
  { label: 'Assignment', group: 'Write from a topic', instruction: 'Write a short assignment answer of at most 250 words on this topic. Use these headings: Introduction, Main points, Conclusion.' },
  { label: 'Formal email', group: 'Write from a topic', instruction: 'Write a short, formal email for this purpose. Do not invent reasons, dates or names. Start with a "Subject:" line. Use placeholders such as [Your name] for details that are not given.' },
  { label: 'Cold email', group: 'Write from a topic', instruction: 'Write a short cold email, under 130 words, to someone the writer does not know. Do not invent facts about the writer or reader. Start with a "Subject:" line, say why you are writing, and end with one clear, polite request. Use placeholders such as [Your name] for details that are not given.' },
  { label: 'Project report outline', group: 'Write from a topic', instruction: 'Write an outline for a computer science project report on this topic. Use numbered sections: Abstract, Introduction, Requirements, Design, Implementation, Testing, Results, Conclusion and References. Under each, give one or two short points specific to the topic.' },
  { label: 'Presentation outline', group: 'Write from a topic', instruction: 'Write an outline for a presentation of 6 to 8 slides on this topic. For each slide give "Slide N: title" and 2 or 3 short bullet points.' },
  { label: 'Summarize', group: 'Explain', instruction: 'Summarize the text in one short paragraph of at most 100 words.' },
  { label: 'Key points', group: 'Explain', instruction: 'List the key points of the text as short bullet points.' },
  { label: 'Explain simply', group: 'Explain', instruction: 'Explain this idea in very simple words, as if to a ten-year-old. Use one everyday example. Use at most 150 words.' },
  { label: 'Explain code', group: 'Explain', instruction: 'Explain what this code does. Start with one sentence on its purpose, then explain the important lines in order, then say what it outputs.' },
  { label: 'Fix code', group: 'Explain', instruction: 'Find the bugs in this code. List each bug in one line, then give the corrected code. If the code is already correct, say so.' },
]
export const writingGroups: WritingGroup[] = ['Improve your draft', 'Write from a topic', 'Explain']

export const DRAFT_LIMIT = 5000
export const REWRITE_LIMIT = 2000
