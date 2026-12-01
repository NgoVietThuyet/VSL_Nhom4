import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NzMessageService } from 'ng-zorro-antd/message';
import { SharedModules } from '../../shared/ng-zorro.module';
import { API_BASE } from '../../core/config/api.config';
import { QuizFormDrawerComponent } from './quiz-form-drawer/quiz-form-drawer.component';

@Component({
  selector: 'app-quiz',
  standalone: true,
  imports: [SharedModules, QuizFormDrawerComponent],
  templateUrl: './quiz.component.html',
  styleUrls: ['./quiz.component.scss']
})
export class QuizComponent implements OnInit {
  private readonly OVERVIEW_API = API_BASE + '/admin/quiz/overview';
  private readonly ATTEMPTS_API = API_BASE + '/admin/quiz/attempts';
  private readonly TOPICS_API = API_BASE + '/admin/topics';
  private readonly QUIZZES_API = API_BASE + '/admin/quiz/quizzes';

  overview: any = null;
  attempts: any[] = [];
  topics: any[] = [];
  quizzes: any[] = [];
  loading = false;
  quizLoading = false;
  selectedTopicId: number | null = null;

  drawerVisible = false;
  editingQuizId: number | null = null;

  pageIndex = 1;
  pageSize = 10;

  constructor(private http: HttpClient, private message: NzMessageService) {}

  get filteredQuizzes(): any[] {
    return this.selectedTopicId == null
      ? this.quizzes
      : this.quizzes.filter((q) => q.topicId === this.selectedTopicId);
  }

  ngOnInit(): void {
    this.fetchOverview();
    this.fetchTopics();
    this.fetchAttempts();
    this.fetchQuizzes();
  }

  fetchOverview(): void {
    this.http.get<{ data: any }>(this.OVERVIEW_API).subscribe({
      next: (res) => this.overview = res.data
    });
  }

  fetchTopics(): void {
    this.http.get<{ data: any[] }>(this.TOPICS_API).subscribe({
      next: (res) => this.topics = res.data || []
    });
  }

  fetchAttempts(): void {
    this.loading = true;
    this.pageIndex = 1;
    let url = this.ATTEMPTS_API;
    if (this.selectedTopicId != null) {
      url += `?topicId=${this.selectedTopicId}`;
    }

    this.http.get<{ data: any[] }>(url).subscribe({
      next: (res) => {
        this.attempts = res.data || [];
        this.loading = false;
      },
      error: () => {
        this.message.error('Không thể tải lịch sử làm bài');
        this.loading = false;
      }
    });
  }

  fetchQuizzes(): void {
    this.quizLoading = true;
    this.http.get<{ data: any[] }>(this.QUIZZES_API).subscribe({
      next: (res) => {
        this.quizzes = res.data || [];
        this.quizLoading = false;
      },
      error: () => {
        this.message.error('Không thể tải danh sách bộ đề');
        this.quizLoading = false;
      }
    });
  }

  onTopicChange(): void {
    this.fetchAttempts();
  }

  refresh(): void {
    this.fetchOverview();
    this.fetchAttempts();
    this.fetchQuizzes();
  }

  openCreate(): void {
    this.editingQuizId = null;
    this.drawerVisible = true;
  }

  openEdit(q: any): void {
    this.editingQuizId = q.quizId;
    this.drawerVisible = true;
  }

  onSaved(): void {
    this.drawerVisible = false;
    this.fetchQuizzes();
    this.fetchOverview();
  }

  togglePublish(q: any): void {
    if (q._toggling) return;
    q._toggling = true;
    this.http.patch<{ data: any }>(`${this.QUIZZES_API}/${q.quizId}/publish`, {}).subscribe({
      next: (res) => {
        q.isPublished = res.data?.isPublished;
        q._toggling = false;
        this.message.success(q.isPublished ? 'Đã xuất bản cho học viên' : 'Đã chuyển về bản nháp');
        this.fetchOverview();
      },
      error: (err) => {
        q._toggling = false;
        this.message.error(err?.error?.message || 'Không đổi được trạng thái');
      }
    });
  }

  deleteQuiz(q: any): void {
    this.http.delete(`${this.QUIZZES_API}/${q.quizId}`).subscribe({
      next: () => {
        this.message.success('Đã xóa bộ đề');
        this.fetchQuizzes();
        this.fetchOverview();
      },
      error: (err) => this.message.error(err?.error?.message || 'Xóa bộ đề thất bại')
    });
  }

  initials(name?: string): string {
    return (name || '?')
      .split(' ')
      .filter(Boolean)
      .slice(-2)
      .map(w => w[0])
      .join('')
      .toUpperCase();
  }
}
