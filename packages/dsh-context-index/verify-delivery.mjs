// Separate opt-in deployment instruction. Neither a file reader nor an approval.
export const name='verify-file-delivery'
export const inject=['systemPrompt']
export function apply(ctx) {
  ctx.systemPrompt.section({
    name:'verify-file-delivery:check',order:610,interpolate:false,
    text:'For a requested file deliverable, after the last write and before reporting completion, read back the saved deliverables within the allowed scope. Check the saved content against the request and parse structured files. A write acknowledgement alone is insufficient. If verification is unavailable, state what remains unverified. Do not read unrelated files or expose sensitive content.'
  })
}
