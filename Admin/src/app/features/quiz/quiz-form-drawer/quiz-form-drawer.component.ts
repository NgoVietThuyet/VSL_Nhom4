import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { NzMessageService } from 'ng-zorro-antd/message';
import { SharedModules } from '../../../shared/ng-zorro.module';
import { API_BASE } from '../../../core/config/api.config';

interface OptionForm {
  optionText: string;
  isCorrect: boolean;
}

interface QuestionForm {
  signId: number | null;
  questionText: string;
  explanation: string;
  points: number;
  options: OptionForm[];
  collapsed?: boolean;
}

interface QuizForm {
  topicId: number | null;
  title: string;
  description: string;
  emoji: string;
  timeLimitMin: number | null;
  passScore: number;
  isPublished: boolean;
  questions: QuestionForm[];
}

const LABELS = ['A', 'B', 'C', 'D'];

@Component({
  selector: 'app-quiz-form-drawer',
  standalone: true,
  imports: [SharedModules],
  templateUrl: './quiz-form-drawer.component.html',
  styleUrls: ['./quiz-form-drawer.component.scss']
})
export class QuizFormDrawerComponent implements OnChanges {
  private readonly QUIZ_API = API_BASE + '/admin/quiz/quizzes';
  private readonly SIGN_API = API_BASE + '/admin/quiz/sign-options';

  @Input() visible = false;
  @Input() quizId: number | null = null;
  @Input() topics: any[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  readonly labels = LABELS;
  form: QuizForm = this.emptyForm();
  signs: any[] = [];
  signMap = new Map<number, any>();
  loading = false;
  saving = false;
  generating = false;
  generateCount = 5;

  constructor(private http: HttpClient, private message: NzMessageService) {}

  get isEdit(): boolean {
    return this.quizId != null;
  }

  get totalPoints(): number {
    return this.form.questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.loadSigns();
      if (this.quizId != null) {
        this.load(this.quizId);
      } else {
        this.form = this.emptyForm();
        this.addQuestion();
      }
    }
  }

  private emptyForm(): QuizForm {
    return {
      topicId: null,
      title: '',
      description: '',
      emoji: '📝',
      timeLimitMin: 5,
      passScore: 80,
      isPublished: false,
      questions: []
    };
  }

  private emptyQuestion(): QuestionForm {
    return {
      signId: null,
      questionText: '',
      explanation: '',
      points: 10,
      options: LABELS.map((_, i) => ({ optionText: '', isCorrect: i === 0 }))
    };
  }

  loadSigns(): void {
    this.http.get<{ data: any[] }>(this.SIGN_API).subscribe({
      next: (res) => {
        this.signs = res.data || [];
        this.signMap = new Map(this.signs.map((s) => [s.signId, s]));
      }
    });
  }

  load(id: number): void {
    this.loading = true;
    this.http.get<{ data: any }>(`${this.QUIZ_API}/${id}`).subscribe({
      next: (res) => {
        const q = res.data;
        this.form = {
          topicId: q.topicId ?? null,
          title: q.title || '',
          description: q.description || '',
          emoji: q.emoji || '',
          timeLimitMin: q.timeLimitSec ? Math.round(q.timeLimitSec / 60) : null,
          passScore: q.passScore ?? 80,
          isPublished: !!q.isPublished,
          questions: (q.questions || []).map((x: any) => this.toQuestionForm(x))
        };
        this.loading = false;
      },
      error: () => {
        this.message.error('Không tải được bộ đề');
        this.loading = false;
      }
    });
  }

  private toQuestionForm(x: any): QuestionForm {
    const options: OptionForm[] = (x.options || []).map((o: any) => ({
      optionText: o.optionText || '',
      isCorrect: !!o.isCorrect
    }));
    while (options.length < LABELS.length) options.push({ optionText: '', isCorrect: false });
    return {
      signId: x.signId ?? null,
      questionText: x.questionText || '',
      explanation: x.explanation || '',
      points: x.points || 10,
      options: options.slice(0, LABELS.length),
      collapsed: true
    };
  }

  // ── Câu hỏi ──

  addQuestion(): void {
    this.form.questions.forEach((q) => (q.collapsed = true));
    this.form.questions.push(this.emptyQuestion());
  }

  duplicateQuestion(i: number): void {
    const copy: QuestionForm = JSON.parse(JSON.stringify(this.form.questions[i]));
    copy.collapsed = false;
    this.form.questions.splice(i + 1, 0, copy);
  }

  removeQuestion(i: number): void {
    this.form.questions.splice(i, 1);
  }

  dropQuestion(event: CdkDragDrop<QuestionForm[]>): void {
    moveItemInArray(this.form.questions, event.previousIndex, event.currentIndex);
  }

  setCorrect(q: QuestionForm, idx: number): void {
    q.options.forEach((o, i) => (o.isCorrect = i === idx));
  }

  correctIndex(q: QuestionForm): number {
    return q.options.findIndex((o) => o.isCorrect);
  }

  onSignChange(q: QuestionForm): void {
    const s = q.signId != null ? this.signMap.get(q.signId) : null;
    if (s && !q.questionText.trim()) {
      q.questionText = 'Ký hiệu trong hình có ý nghĩa gì?';
    }
  }

  /** Lỗi đầu tiên của câu hỏi, null = hợp lệ. Khớp với kiểm tra phía BE. */
  questionError(q: QuestionForm): string | null {
    if (!q.questionText.trim()) return 'Chưa nhập nội dung câu hỏi';
    const filled = q.options.filter((o) => o.optionText.trim());
    if (filled.length < 2) return 'Cần ít nhất 2 đáp án';
    const correct = q.options.find((o) => o.isCorrect);
    if (!correct || !correct.optionText.trim()) return 'Đáp án đúng đang để trống';
    return null;
  }

  // ── Sinh nhanh từ ký hiệu ──

  generate(): void {
    this.generating = true;
    const params: string[] = [`count=${this.generateCount || 5}`];
    if (this.form.topicId != null) params.push(`topicId=${this.form.topicId}`);
    this.http.get<{ data: any }>(`${this.QUIZ_API}/generate?${params.join('&')}`).subscribe({
      next: (res) => {
        const draft = res.data;
        const generated = (draft.questions || []).map((x: any) => this.toQuestionForm(x));
        // Bỏ câu hỏi trống mặc định nếu admin chưa nhập gì
        this.form.questions = this.form.questions.filter((q) => q.questionText.trim() || q.options.some((o) => o.optionText.trim()));
        this.form.questions.push(...generated);
        if (!this.form.title.trim()) this.form.title = draft.title || '';
        if (!this.form.emoji.trim() || this.form.emoji === '📝') this.form.emoji = draft.emoji || this.form.emoji;
        this.message.success(`Đã thêm ${generated.length} câu hỏi từ ký hiệu`);
        this.generating = false;
      },
      error: (err) => {
        this.message.error(err?.error?.message || 'Không sinh được câu hỏi');
        this.generating = false;
      }
    });
  }

  // ── Lưu ──

  save(): void {
    if (!this.form.title.trim()) {
      this.message.warning('Vui lòng nhập tiêu đề quiz');
      return;
    }
    if (this.form.isPublished && this.form.questions.length === 0) {
      this.message.warning('Cần ít nhất 1 câu hỏi để xuất bản');
      return;
    }
    const badIdx = this.form.questions.findIndex((q) => this.questionError(q));
    if (badIdx >= 0) {
      const q = this.form.questions[badIdx];
      q.collapsed = false;
      this.message.warning(`Câu ${badIdx + 1}: ${this.questionError(q)}`);
      return;
    }

    const body = {
      topicId: this.form.topicId,
      title: this.form.title.trim(),
      description: this.form.description,
      emoji: this.form.emoji,
      timeLimitSec: this.form.timeLimitMin ? this.form.timeLimitMin * 60 : null,
      passScore: this.form.passScore,
      isPublished: this.form.isPublished,
      questions: this.form.questions.map((q) => ({
        signId: q.signId,
        questionText: q.questionText,
        explanation: q.explanation,
        points: q.points,
        options: q.options
          .filter((o) => o.optionText.trim())
          .map((o) => ({ optionText: o.optionText, isCorrect: o.isCorrect }))
      }))
    };

    this.saving = true;
    const req = this.isEdit
      ? this.http.put(`${this.QUIZ_API}/${this.quizId}`, body)
      : this.http.post(this.QUIZ_API, body);
    req.subscribe({
      next: () => {
        this.message.success(this.isEdit ? 'Đã cập nhật bộ đề' : 'Đã tạo bộ đề');
        this.saving = false;
        this.saved.emit();
      },
      error: (err) => {
        this.message.error(err?.error?.message || 'Lưu bộ đề thất bại');
        this.saving = false;
      }
    });
  }

  close(): void {
    this.closed.emit();
  }
}
