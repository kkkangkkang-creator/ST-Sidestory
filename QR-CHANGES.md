# 현재 ST 연결의 입력 변경

일반 생성에서 바뀐 문구만 비교합니다. 편 번호는 1편에서 2편을 잇는 경우입니다. 스토리·분석·HTML 등 형식별 작성 지시문 자체는 유지합니다.

## 원문

| 항목 | 0.24.0 | 0.25.0 |
|---|---|---|
| 요청 소개 | <code>OOC: This turn is a Side Story request from the user, not the next roleplay turn. Everything above (character and persona info, world info, summaries, chat history) is shared canon to draw on. Do not write the next roleplay reply; create the separate piece described below.</code> | — |
| 프리셋 해석 | <code>Keep the preset's prose style, narration voice and register, formatting conventions, content boundaries, banned expressions and character-voice guidance. They define how this piece should read.<br>Set aside, for this turn only, the rules that exist to run the roleplay turn by turn: writing {{char}}'s next reply, reply-length limits, status panels, trackers, choice menus and other per-turn add-ons. Whether {{user}}'s actions may be written is decided in &lt;output&gt; below.<br>If the preset asks you to think about or analyze the user's latest input before writing, apply that to this request.</code> | — |
| 자동 시점 | <code>Decide from the request when and where this piece is set. Do not assume it simply continues from the latest chat message; set it right after the roleplay only if the request asks what happens next there.</code> | — |
| 새로 쓰기 | <code>Create the piece &lt;user_request&gt; describes.</code> | — |
| 이전 편 표시 | <code>OOC: Side Story — part 1</code> | <code>[Article 1]</code> |
| 이어쓰기 시점 | <code>Part 2 of an ongoing side story. The end of the chat history, from the first "OOC: Side Story" marker onward, holds the earlier part of this side story: your own writing, not roleplay turns. Continue right after the last one, where &lt;resume_point&gt; ends. Any roleplay before them is background canon from when this series began; do not continue the roleplay chat.</code> | <code>Continue with part 2 from the end of the last article. Write only the new part.</code> |
| 이어쓰기 중복 지시 | <code>&lt;user_request&gt; describes what comes NEXT, starting right after &lt;resume_point&gt;. Write only the new part. Do not retell, summarize or rewrite earlier parts, and do not restart events that already happened in them. </code> | — |
| 형식 변경 | <code>The previous part was a 스토리 result; this part is a HTML result that follows on from it.</code> | <code>This part uses the HTML format.</code> |
| 초안 위치 | <code>The draft to revise is the last message of the chat history, right after its "OOC: Side Story" marker.</code> | — |
| 고쳐 쓰기 | <code>Revise &lt;draft_to_revise&gt; as &lt;user_request&gt; asks and return the complete revised piece. Keep what the request does not ask to change.</code> | <code>Revise the last article in the history. Return the complete revised piece, keeping everything else intact.</code> |
| 다시 만들기 | <code>This is a fresh attempt; do not reuse earlier wording.</code> | <code>Make a fresh attempt at the same request.</code> |

## 한국어 뜻

| 항목 | 0.24.0 | 0.25.0 |
|---|---|---|
| 요청 소개 | 이번 유저 요청은 다음 RP 턴이 아니라 별도의 외전이다. 앞서 제공된 캐릭터, 페르소나, 월드인포, 요약과 대화를 공통 설정으로 참고하고 아래 요청에 따라 별도 작품을 작성한다. | 삭제 |
| 프리셋 해석 | 프리셋의 문체, 서술 어조와 격식, 형식, 내용 경계, 금지 표현, 인물별 말투는 유지한다. 이번에는 다음 캐릭터 답변, 분량 제한, 상태창, 추적 항목, 선택지 등 턴 진행용 규칙은 보류한다. 유저의 행동을 쓸지는 출력 조건에 따른다. 프리셋이 최신 입력에 대한 사고와 분석을 요구한다면 이 요청에 적용한다. | 기본 머리말 삭제. 기존 사용자 지정 문구는 유지 |
| 자동 시점 | 요청에서 시점과 장소를 정한다. 최근 대화의 연속으로 단정하지 말고, 그다음을 요구할 때만 본편 직후를 배경으로 한다. | 자동 시점 지시 삭제. 직접 선택한 시점 지시는 유지 |
| 새로 쓰기 | 유저 요청대로 작품을 작성한다. | 추가 지시 삭제. 요청 원문을 입력 마지막에 배치 |
| 이전 편 표시 | 역할극 밖의 안내로 외전 1편을 알림 | 아티클 1편. 별도 유저 턴 없이 본문 첫 줄에 표시 |
| 이어쓰기 시점 | 진행 중인 외전의 2편이다. 첫 외전 표시부터는 이전에 작성한 외전이다. 마지막 외전 끝에서 이어 쓰고 그 앞의 본편은 시작 당시 배경으로만 쓴다. | 마지막 아티클이 끝난 지점에서 2편을 이어 쓴다. 새 부분만 작성한다. |
| 이어쓰기 중복 지시 | 직전 편 끝에서 이어 쓰고 새 부분만 작성한다. 지난 사건을 반복하거나 요약하거나 다시 쓰지 않는다. | 앞선 이어쓰기 문장에 통합 |
| 형식 변경 | 직전 편은 스토리이고 이번 편은 그 뒤를 잇는 HTML이다. | 이번 편은 HTML 형식으로 작성한다. |
| 초안 위치 | 수정할 초안은 채팅 기록 마지막의 외전 표시 바로 다음 메시지다. | 수정 지시에 통합 |
| 고쳐 쓰기 | 요청에 따라 초안을 수정하고 전체 수정본을 반환한다. 요청하지 않은 내용은 유지한다. | 기록의 마지막 아티클을 수정한다. 나머지는 그대로 두고 전체 수정본을 반환한다. |
| 다시 만들기 | 새 시도이므로 이전 표현을 재사용하지 않는다. | 같은 요청으로 새롭게 작성한다. |

## 입력과 자료의 위치


| 항목 | 0.24.0 | 0.25.0 |
|---|---|---|
| 외전 요청 | `<SIDESTORY>` 안에 지시와 자료를 묶어 뒤에 추가 | Chat History 안의 마지막 유저 메시지. 후속 프리셋 지시는 원래 위치 유지 |
| 직접 요약과 월드인포 | `<summary>`와 `<world_info>`를 요청에 포함 | 채팅 기록에서 별도로 전달 |
| 직전 편 | `<resume_point>`에 끝부분을 반복 | 아티클 원문은 기록에 한 번만 전달 |
| 이전 편 요약 | 요청문 앞에 삽입 | 빠진 편만 별도 기록으로 보충 |
