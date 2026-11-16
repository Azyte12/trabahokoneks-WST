<?php

namespace App\Support;

use Illuminate\Routing\Route;

/** Explicit, fictional contracts shared by the web and Android documentation. */
class PortalApiDocumentation
{
    public static function forRoute(Route $route): array
    {
        $method = $route->methods()[0];
        $action = $route->getActionName();
        $key = str_contains($action, '@') ? class_basename(explode('@', $action)[0]).'@'.$route->getActionMethod() : $route->uri();
        if ($route->uri() === 'sanctum/csrf-cookie') {
            $key = $route->uri();
        }
        if (in_array($key, ['PortalController@address', 'PortalController@saveWorker'], true)) {
            $key .= ':'.$method;
        }
        $definitions = self::definitions();
        if (! isset($definitions[$key])) {
            throw new \LogicException('Missing documentation contract for '.$method.' '.$route->uri().' ('.$key.').');
        }

        return $definitions[$key];
    }

    private static function field(string $type, string $description, mixed $example, bool $required = true): array
    {
        return compact('type', 'description', 'example', 'required');
    }

    private static function endpoint(string $title, string $access, string $description, array $body = [], array $response = [], array $query = [], int $status = 200, ?int $perPage = null, bool $binary = false): array
    {
        return compact('title', 'access', 'description', 'body', 'response', 'query', 'status', 'perPage', 'binary');
    }

    public static function user(): array
    {
        return ['user_id' => 1, 'full_name' => 'Example Client', 'email' => 'client@example.test', 'contact_number' => '09123456789', 'role' => 'client', 'account_status' => 'active', 'avatar_url' => null];
    }

    public static function worker(): array
    {
        return ['worker_id' => 1, 'user_id' => 2, 'full_name' => 'Example Worker', 'bio' => 'Local carpentry and repairs.', 'base_rate' => '500.00', 'years_experience' => 3, 'operating_radius_km' => '10.00', 'latitude' => 12.75, 'longitude' => 121.49, 'verification_status' => 'Pending', 'is_available' => false];
    }

    public static function job(): array
    {
        return ['request_id' => 1, 'client_id' => 1, 'worker_id' => 1, 'category_id' => 1, 'client_name' => 'Example Client', 'worker_name' => 'Example Worker', 'category_name' => 'Carpentry', 'job_description' => 'Repair the kitchen cabinet.', 'service_address' => 'Example Street, Bongabong', 'scheduled_date' => '2027-01-15T01:00:00Z', 'status' => 'Pending', 'quote_status' => 'Awaiting quote', 'quote_version' => 0, 'total_amount' => '500.00'];
    }

    private static function definitions(): array
    {
        $user = self::user();
        $worker = self::worker();
        $job = self::job();
        $category = ['category_id' => 1, 'category_name' => 'Carpentry', 'description' => 'Woodwork and repairs.', 'is_active' => true];
        $reason = self::field('string', 'Reason for the recorded action, 5–1000 characters.', 'Reviewed the example record.');
        $revision = self::field('string', 'Optional 64-character revision from the latest read. A stale revision returns 409.', str_repeat('0', 64), false);
        $password = self::field('string', 'Current account password.', 'ExamplePassword123!');
        $document = ['document_id' => 1, 'document_type' => 'Government ID', 'review_status' => 'Pending', 'created_at' => '2026-11-01T01:00:00Z', 'reviewed_at' => null];
        $notification = ['notification_id' => 1, 'title' => 'Service request updated', 'message' => 'Example booking update.', 'notification_type' => 'request_status', 'related_request_id' => 1, 'is_read' => false, 'created_at' => '2026-11-01T01:00:00Z'];
        $account = ['id' => 1, 'account_name' => 'Example Worker', 'masked_number' => '09*****6789', 'verification_status' => 'Pending', 'revision' => 1, 'street_line_1' => 'Example Street', 'city' => 'Bongabong'];
        $location = ['address_details' => 'Example Street', 'barangay' => 'Poblacion', 'municipality' => 'Bongabong', 'province' => 'Oriental Mindoro', 'latitude' => 12.75, 'longitude' => 121.49];
        $payment = ['request_id' => 1, 'request_status' => 'Completed', 'quoted_base_rate' => '500.00', 'payment_id' => 1, 'payment_method' => 'online', 'payment_provider' => 'Xendit', 'amount' => '500.00', 'currency' => 'PHP', 'payment_status' => 'Paid', 'paid_at' => '2026-11-01T01:00:00Z'];
        $payout = ['id' => 1, 'payment_id' => 1, 'request_id' => 1, 'worker_id' => 1, 'worker_name' => 'Example Worker', 'amount_centavos' => 50000, 'currency' => 'PHP', 'status' => 'Requested', 'attempt_count' => 0, 'received_at' => null, 'last_error' => null, 'transfer' => null];
        $report = ['report_id' => 1, 'request_id' => 1, 'report_category' => 'Service issue', 'description' => 'Please review this example appointment.', 'report_status' => 'Open', 'resolution_notes' => null];
        $ranking = ['rating_weight' => 40, 'distance_weight' => 30, 'completed_jobs_weight' => 20, 'experience_weight' => 10];
        $palette = AppearancePalette::DEFAULTS;
        $categoryBody = [
            'category_name' => self::field('string', 'Unique category name, up to 100 characters.', 'Example gardening'),
            'description' => self::field('string', 'Optional description, up to 2000 characters.', 'Local garden maintenance.', false),
            'is_active' => self::field('boolean', 'Whether the category can be selected for services.', true),
            'reason' => $reason,
        ];
        $profileBody = [
            'bio' => self::field('string', 'Service description, up to 2000 characters.', 'Local carpentry and repairs.'),
            'base_rate' => self::field('number', 'Starting PHP rate, 1–1000000.', 500),
            'operating_radius_km' => self::field('number', 'Service radius, 1–200 km.', 10),
            'years_experience' => self::field('integer', 'Whole years of experience, 0–80.', 3),
            'latitude' => self::field('number', 'Latitude, -90 to 90.', 12.75),
            'longitude' => self::field('number', 'Longitude, -180 to 180.', 121.49),
            'skills' => self::field('integer[]', 'One to 30 distinct active category IDs.', [1]),
            'expected_revision' => $revision,
        ];
        $identityDecision = [
            'verification_status' => self::field('string', 'Verified, Rejected, or Needs Review.', 'Verified'),
            'reason' => $reason,
        ];
        $device = [
            'installation_id' => self::field('string', 'Device installation UUID generated by the app.', '11111111-1111-4111-8111-111111111111'),
            'installation_secret' => self::field('string', 'Installation proof, 64 lowercase hexadecimal characters. Use the app-generated secret.', str_repeat('0', 64)),
        ];
        $search = ['search' => self::field('string', 'Optional name or email search, up to 100 characters.', 'Example', false)];
        $perPage = ['per_page' => self::field('integer', 'Page size, 1–50. Default 20.', 20, false)];

        return [
            'sanctum/csrf-cookie' => self::endpoint('Initialize CSRF cookies', 'Public', 'Call before portal login or registration. The response sets XSRF-TOKEN and the session cookie. Send the URL-decoded XSRF-TOKEN as X-XSRF-TOKEN on subsequent writes.', status: 204),
            'api/me' => self::endpoint('Read the portal session', 'All active accounts', 'Return the currently signed-in account.', response: ['user' => $user]),
            'api/user' => self::endpoint('Read the account (legacy URL)', 'All active accounts', 'Compatibility endpoint returning the current user directly.', response: $user),
            'AuthController@register' => self::endpoint('Register a portal account', 'Public', 'Create a Client or Worker. Sign in separately through POST /login after registration. Worker profiles start Pending and unavailable. Admin registration is unavailable.', body: [
                'full_name' => self::field('string', 'Account name, up to 150 characters.', 'Example Client'),
                'email' => self::field('string', 'Unique valid email address.', 'client@example.test'),
                'contact_number' => self::field('string', 'Contact number, up to 20 characters.', '09123456789'),
                'password' => self::field('string', 'Password, at least 8 characters.', 'ExamplePassword123!'),
                'password_confirmation' => self::field('string', 'Must match password.', 'ExamplePassword123!'),
                'role' => self::field('string', 'client or worker.', 'client'),
            ], response: ['message' => 'Registration successful', 'user' => $user], status: 201),
            'AuthController@login' => self::endpoint('Log in to the portal', 'Public', 'Start a Laravel session after initializing CSRF cookies. Invalid credentials or an inactive account return 422 with an email validation error.', body: [
                'email' => self::field('string', 'Registered email address.', 'client@example.test'),
                'password' => self::field('string', 'Account password.', 'ExamplePassword123!'),
            ], response: ['message' => 'Login successful', 'user' => $user]),
            'AuthController@logout' => self::endpoint('Log out of the portal', 'All active accounts', 'Invalidate the current browser session.', response: ['message' => 'Logout successful']),
            'AppearanceController@show' => self::endpoint('Read the system color palette', 'Public', 'Return the saved color palette and revision used by the website.', response: ['palette' => $palette, 'revision' => 0]),
            'AppearanceController@update' => self::endpoint('Update the system color palette', 'Admin', 'Submit all palette colors. Colors must meet the application contrast checks. An outdated revision returns 409.', body: [
                'palette' => self::field('object', 'Complete palette. Every key shown in the example is required and must be a #RRGGBB color.', $palette),
                'revision' => self::field('integer', 'Revision from GET /api/appearance.', 0), 'reason' => $reason,
            ], response: ['message' => 'System colors saved.', 'palette' => $palette, 'revision' => 1]),
            'AccountPaymentController@profile' => self::endpoint('Read account settings', 'All active accounts', 'Return editable account details, the Worker service summary when applicable, and a revision for concurrent edits.', response: ['user' => $user, 'worker' => null, 'profile_revision' => str_repeat('0', 64)]),
            'AccountPaymentController@updateProfile' => self::endpoint('Update account settings', 'All active accounts', 'Update the account name and phone number. Worker service or name changes can require Admin reverification.', body: [
                'full_name' => self::field('string', 'Required full name, up to 150 characters.', 'Example Client'),
                'contact_number' => self::field('string', 'Required contact number, up to 20 characters.', '09123456789'),
                'bio' => self::field('string', 'Worker bio, up to 2000 characters.', 'Local repairs.', false),
                'base_rate' => self::field('number', 'Worker base rate, 1–1000000 PHP.', 500, false),
                'operating_radius_km' => self::field('number', 'Worker radius, 1–200 km.', 10, false), 'expected_revision' => $revision,
            ], response: ['message' => 'Profile updated']),
            'AccountPaymentController@changePassword' => self::endpoint('Change the account password', 'All active accounts', 'Verify the current password and change it. Other sessions are signed out and previously issued JWTs are revoked. Mobile callers must sign in again.', body: [
                'current_password' => $password,
                'password' => self::field('string', 'New password, 8–255 characters.', 'NewExamplePassword123!'),
                'password_confirmation' => self::field('string', 'Must match the new password.', 'NewExamplePassword123!'),
            ], response: ['message' => 'Password changed. Other sessions have been signed out.']),
            'ProfilePhotoController@store' => self::endpoint('Upload a profile picture', 'All active accounts', 'Upload multipart form data. Optional avatar version protects against concurrent replacement.', body: [
                'photo' => self::field('file', 'JPEG, PNG or WebP image. Maximum 3 MB and 4096 × 4096 pixels.', null),
                'expected_avatar_version' => self::field('string', 'Optional current 16-character avatar version, or null when no avatar exists.', null, false),
            ], response: ['message' => 'Profile picture updated.', 'avatar_url' => 'https://example.test/api/profile-photos/1?v=0000000000000000']),
            'ProfilePhotoController@destroy' => self::endpoint('Remove the profile picture', 'All active accounts', 'Remove the current account picture and restore initials.', body: ['expected_avatar_version' => self::field('string', 'Optional current 16-character avatar version.', '0000000000000000', false)], response: ['message' => 'Profile picture removed.', 'avatar_url' => null]),
            'ProfilePhotoController@show' => self::endpoint('Download a profile picture', 'All active accounts', 'Return a JPEG, PNG or WebP image. Missing or inaccessible pictures return 404.', query: ['v' => self::field('string', 'Optional avatar version for cache invalidation.', '0000000000000000', false)], binary: true),
            'WorkerController@index' => self::endpoint('Discover ranked workers', 'All active accounts', 'Return all active Worker accounts with skills, rates, ratings, completed jobs, coordinates and ranking scores. Web search, category filtering and two-card pagination happen in React. The saved Client address supplies the origin, with a Bongabong reference point fallback.', response: [
                'data' => [$worker + ['skills' => [$category], 'rating_avg' => null, 'rating_count' => 0, 'completed_jobs' => 0, 'distance_km' => 1.2, 'ranking_score' => 22.5, 'avatar_url' => null]],
                'total' => 1, 'origin' => ['latitude' => 12.75, 'longitude' => 121.49, 'label' => 'Bongabong reference point'], 'ranking' => $ranking,
            ]),
            'SkillCategoryController@index' => self::endpoint('List service categories for the portal', 'All active accounts', 'List categories, ten per page. Admins can see inactive categories. Clients and Workers see active categories.', response: $category, perPage: 10),
            'SkillCategoryController@show' => self::endpoint('Read a service category', 'All active accounts', 'Read a category by its category_id. Inactive categories return 404 to non-Admin accounts.', response: ['data' => $category, 'message' => 'Service category retrieved.', 'status' => 200]),
            'PortalController@overview' => self::endpoint('Read dashboard statistics', 'All active accounts', 'Return counts scoped to the current role. Admin totals cover the network. Worker and Client totals cover their own jobs.', response: ['name' => 'Example Client', 'counts' => ['Pending' => 1], 'confirmed_payments' => '500.00', 'unread_notifications' => 1, 'worker' => null, 'pending_workers' => null, 'open_reports' => null]),
            'PortalController@address:GET' => self::endpoint('Read the saved service address', 'Client', 'Return the default address, or null, and its revision.', response: ['location' => $location, 'address_revision' => str_repeat('0', 64)]),
            'PortalController@address:PUT' => self::endpoint('Save the service address', 'Client', 'Save the default address and map coordinates. Pass the latest revision to detect concurrent edits.', body: [
                'address_details' => self::field('string', 'Street or address, up to 255 characters.', 'Example Street'),
                'barangay' => self::field('string', 'Barangay, up to 100 characters.', 'Poblacion'),
                'municipality' => self::field('string', 'Municipality, up to 100 characters.', 'Bongabong'),
                'province' => self::field('string', 'Province, up to 100 characters.', 'Oriental Mindoro'),
                'latitude' => $profileBody['latitude'], 'longitude' => $profileBody['longitude'], 'expected_revision' => $revision,
            ], response: ['message' => 'Service address saved.']),
            'PortalController@saved' => self::endpoint('List saved worker IDs', 'Client', 'Return only the current Client account’s saved worker IDs.', response: ['worker_ids' => [1]]),
            'PortalController@saveWorker:PUT' => self::endpoint('Save a worker', 'Client', 'Save an active Worker for the current Client. Repeating the request keeps one saved entry.', response: ['message' => 'Saved workers updated.']),
            'PortalController@saveWorker:DELETE' => self::endpoint('Unsave a worker', 'Client', 'Remove a Worker from the current Client’s saved list. Repeating removal is supported.', response: ['message' => 'Saved workers updated.']),
            'OperationsController@clientRequests' => self::endpoint('List the Client’s requests', 'Client', 'List the current Client’s bookings with Worker, category, quote and submitted review information.', response: $job + ['submitted_rating' => null], perPage: 10),
            'OperationsController@requestDetails' => self::endpoint('Read a booking', 'Client or Worker', 'Return a booking only to its Client or assigned Worker. An unrelated request ID returns 404.', response: ['request' => $job]),
            'OperationsController@createRequest' => self::endpoint('Request a worker', 'Client', 'Create a Pending booking using the Worker’s provisional base rate. The Worker must be active, verified, available, and offer the selected active category. The schedule must fit their working hours and avoid conflicting jobs.', body: [
                'worker_id' => self::field('integer', 'Verified and available Worker profile ID.', 1),
                'category_id' => self::field('integer', 'An active category offered by the Worker.', 1),
                'job_description' => self::field('string', 'Job details, 10–3000 characters.', 'Repair the kitchen cabinet.'),
                'service_address' => self::field('string', 'Service address, up to 255 characters.', 'Example Street, Bongabong'),
                'scheduled_date' => self::field('string', 'Future ISO 8601 date/time including offset. Stored in UTC; working hours use Asia/Manila.', '2027-01-15T09:00:00+08:00'),
            ], response: ['message' => 'Request created', 'request_id' => 1], status: 201),
            'OperationsController@clientCancel' => self::endpoint('Cancel a Client booking', 'Client', 'Only the owning Client may cancel a Pending or Accepted request. The transition is logged and the other participant is notified.', response: ['message' => 'Request updated', 'status' => 'Cancelled']),
            'OperationsController@workerRequests' => self::endpoint('List assigned job requests', 'Worker', 'List jobs assigned to the current Worker.', response: $job, query: ['view' => self::field('string', 'requests shows Pending jobs; active shows Accepted and In Progress. Omit for all assigned jobs.', 'requests', false)], perPage: 10),
            'OperationsController@workerStatus' => self::endpoint('Change a job’s status', 'Worker', 'Allowed transitions are Pending → Accepted or Declined, Accepted → In Progress, and In Progress → Completed. Starting work requires an accepted quote or a legacy booking. Only the assigned Worker can change the job.', body: ['status' => self::field('string', 'Accepted, Declined, In Progress, or Completed.', 'Accepted')], response: ['message' => 'Request updated', 'status' => 'Accepted']),
            'OperationsController@workerAvailability' => self::endpoint('Change booking availability', 'Worker', 'Enabling bookings requires a complete service profile, Admin verification and approved identity document.', body: ['is_available' => self::field('boolean', 'Whether to accept new bookings.', true)], response: ['is_available' => true]),
            'OperationsController@clientReview' => self::endpoint('Review a completed job', 'Client', 'Only the owning Client can submit one review after completion.', body: ['rating_score' => self::field('integer', 'Whole-number rating, 1–5.', 5), 'review_comment' => self::field('string', 'Optional review, up to 2000 characters.', 'Helpful service.', false)], response: ['message' => 'Review saved'], status: 201),
            'PortalController@reviews' => self::endpoint('Read received reviews', 'Worker', 'List reviews for the current Worker, newest first.', response: ['review_id' => 1, 'request_id' => 1, 'rating_score' => 5, 'review_comment' => 'Helpful service.', 'client_name' => 'Example Client'], query: $perPage, perPage: 20),
            'QuotationController@propose' => self::endpoint('Propose a job quote', 'Worker', 'Only the assigned Worker may quote a Pending or Accepted request. The Client must accept the latest quote version before work starts.', body: [
                'quoted_amount' => self::field('number', 'PHP amount, 1–1000000, at most two decimal places.', 750),
                'quote_notes' => self::field('string', 'Scope and inclusions, 5–2000 characters.', 'Cabinet repair including materials.'),
                'expected_quote_version' => self::field('integer', 'Optional latest quote version. A stale version is rejected.', 0, false),
            ], response: ['message' => 'Quote sent for Client approval.']),
            'QuotationController@accept' => self::endpoint('Accept a job quote', 'Client', 'Accept the latest Proposed quote on an owned Pending or Accepted booking. This sets the agreed amount.', body: ['quote_version' => self::field('integer', 'Current proposed quote version, at least 1.', 1)], response: ['message' => 'Quote accepted.']),
            'WorkerOnboardingController@show' => self::endpoint('Read the Worker onboarding profile', 'Worker', 'Return service details, selected skills, active categories, private document metadata and profile readiness.', response: ['worker' => $worker, 'profile_revision' => str_repeat('0', 64), 'skills' => [1], 'categories' => [$category], 'documents' => [$document], 'is_complete' => false, 'has_approved_identity' => false]),
            'WorkerOnboardingController@update' => self::endpoint('Save the Worker service profile', 'Worker', 'Submit all required service fields together. Changed details set verification to Pending and availability to false.', body: $profileBody, response: ['message' => 'Service profile saved. Changed details require Admin verification.']),
            'WorkerOnboardingController@upload' => self::endpoint('Upload a verification document', 'Worker', 'Upload multipart form data. New documents require Admin review and pause booking availability. Reusing the same client_upload_id with the same file returns 200; a different file with the same ID returns 409.', body: [
                'document_type' => self::field('string', 'Government ID, Training certificate, or Other supporting document.', 'Government ID'),
                'file' => self::field('file', 'JPG, PNG or PDF, maximum 5 MB.', null),
                'client_upload_id' => self::field('string', 'Optional UUID for safe upload retries.', '11111111-1111-4111-8111-111111111111', false),
            ], response: ['message' => 'Private document uploaded for Admin review.', 'document_id' => 1], status: 201),
            'WorkerOnboardingController@download' => self::endpoint('Download a private verification document', 'Worker owner or Admin', 'Only the document’s Worker owner or an Admin can read its private JPG, PNG or PDF file. The Android route is Worker-only.', binary: true),
            'WorkerOnboardingController@review' => self::endpoint('Review one verification document', 'Admin', 'Record a document review decision and reason. This action reviews the document individually.', body: ['review_status' => self::field('string', 'Approved, Rejected, or Needs Review.', 'Approved'), 'reason' => $reason], response: ['message' => 'Document review saved.']),
            'WorkerScheduleController@show' => self::endpoint('Read the Worker calendar', 'Worker', 'Return the Worker’s bookings for a month and their recurring weekly availability. Schedule boundaries use Philippine time.', response: ['jobs' => [$job], 'availability' => [['day_of_week' => 1, 'start_time' => '08:00:00', 'end_time' => '17:00:00']], 'availability_revision' => str_repeat('0', 64)], query: ['month' => self::field('string', 'Optional YYYY-MM month. Defaults to the current Philippine month.', '2027-01', false)]),
            'WorkerScheduleController@update' => self::endpoint('Replace weekly working hours', 'Worker', 'Replace the recurring schedule. Submit an empty availability array to clear it. Up to 21 non-overlapping slots are supported; each end time must be after its start time.', body: [
                'availability' => self::field('object[]', 'Required array. Each slot requires day_of_week (0=Sunday through 6=Saturday), start_time and end_time in HH:mm Philippine time.', [['day_of_week' => 1, 'start_time' => '08:00', 'end_time' => '17:00']]), 'expected_revision' => $revision,
            ], response: ['message' => 'Working hours saved. Existing bookings remain scheduled.']),
            'CommunicationController@conversations' => self::endpoint('List booking conversations', 'Client or Worker', 'Return conversations only for bookings in which the signed-in account participates.', response: $job + ['last_message' => 'Please confirm the schedule.', 'last_message_at' => '2026-11-01T01:00:00Z', 'last_activity_at' => '2026-11-01T01:00:00Z', 'unread_count' => 1], perPage: 10),
            'CommunicationController@messages' => self::endpoint('Read booking messages', 'Client or Worker participant', 'Return messages newest first, 30 per page. Reading does not acknowledge them. Pass read_through_notification_id to the separate read endpoint.', response: ['id' => 1, 'sender_id' => 1, 'sender_name' => 'Example Client', 'body' => 'Please confirm the schedule.', 'created_at' => '2026-11-01T01:00:00Z'], perPage: 30),
            'CommunicationController@send' => self::endpoint('Send a booking message', 'Client or Worker participant', 'Send a message to an owned conversation. Reusing client_message_id with the same text returns the existing message with 200; different text returns 409.', body: [
                'body' => self::field('string', 'Non-empty message, up to 3000 characters.', 'Please confirm the schedule.'),
                'client_message_id' => self::field('string', 'Optional UUID for safe retries.', '11111111-1111-4111-8111-111111111111', false),
            ], response: ['message' => 'Message sent.', 'message_id' => 1], status: 201),
            'CommunicationController@readMessages' => self::endpoint('Acknowledge loaded messages', 'Client or Worker participant', 'Mark message notifications as read through the snapshot returned by the message list, preserving later arrivals.', body: ['through_notification_id' => self::field('integer', 'read_through_notification_id from the loaded message page, at least 0.', 1)], response: ['message' => 'Messages marked as read.']),
            'CommunicationController@notifications' => self::endpoint('List account notifications', 'All active accounts', 'Return only the signed-in account’s notifications and its total unread count across pages.', response: $notification, perPage: 10),
            'CommunicationController@notification' => self::endpoint('Read one notification', 'Client or Worker', 'Return a notification only when it belongs to the current account.', response: ['notification' => $notification]),
            'CommunicationController@markRead' => self::endpoint('Mark a notification as read', 'All active accounts', 'Mark one owned notification as read. Repeating the action is supported.', response: ['message' => 'Notification marked as read.']),
            'CommunicationController@readAll' => self::endpoint('Mark all notifications as read', 'All active accounts', 'Mark the current account’s unread notifications as read.', response: ['message' => 'Notifications marked as read.']),
            'PortalController@reports' => self::endpoint('List submitted support reports', 'All active accounts', 'Return reports submitted by the current account.', response: $report, perPage: 10),
            'PortalController@report' => self::endpoint('Report a booking issue', 'Client or Worker participant', 'Submit an issue for an owned booking to the Admin queue.', body: [
                'request_id' => self::field('integer', 'Booking in which the account participates.', 1),
                'report_category' => self::field('string', 'Service issue, Payment issue, Safety concern, or Other.', 'Service issue'),
                'description' => self::field('string', 'Issue details, 10–3000 characters.', 'Please review this example appointment.'),
            ], response: ['message' => 'Report submitted to Admins.'], status: 201),
            'PortalController@resolveReport' => self::endpoint('Resolve a support report', 'Admin', 'Record the report decision and resolution notes. The action is audited and the reporter is notified.', body: [
                'report_status' => self::field('string', 'Under Review, Resolved, or Dismissed.', 'Resolved'),
                'resolution_notes' => self::field('string', 'Decision notes, 5–2000 characters.', 'Reviewed with both participants.'),
            ], response: ['message' => 'Report decision saved.']),
            'AdminManagementController@accounts' => self::endpoint('List Client or Worker accounts', 'Admin', 'List non-Admin accounts with optional role, name/email and account-status filters.', response: $user, query: $search + [
                'role' => self::field('string', 'client or worker.', 'worker', false),
                'status' => self::field('string', 'active, suspended, or inactive.', 'active', false),
            ], perPage: 10),
            'AdminManagementController@accountStatus' => self::endpoint('Change account status', 'Admin', 'Change a Client or Worker account with an audit reason. Suspension/inactivation revokes sessions and tokens and disables Worker availability. Admin accounts cannot be changed here.', body: ['account_status' => self::field('string', 'active, suspended, or inactive.', 'suspended'), 'reason' => $reason], response: ['message' => 'Account status saved.']),
            'AdminManagementController@cancelBooking' => self::endpoint('Cancel a booking as Admin', 'Admin', 'Cancel a Pending or Accepted booking with an audited reason.', body: ['reason' => $reason], response: ['message' => 'Booking cancelled.']),
            'AdminManagementController@category' => self::endpoint('Create or update a portal category', 'Admin', 'POST creates a category. PUT updates the category identified in the URL. Both require an audit reason.', body: $categoryBody, response: ['message' => 'Category saved.', 'category_id' => 1]),
            'AdminManagementController@settings' => self::endpoint('Read system settings', 'Admin', 'Return active ranking weights and Xendit test-configuration readiness flags.', response: ['ranking' => $ranking, 'payments' => ['provider' => 'Xendit', 'mode' => 'test', 'configured' => false, 'webhook_configured' => false]]),
            'AdminManagementController@updateSettings' => self::endpoint('Update ranking weights', 'Admin', 'Each weight must be 0–100 and the four weights must total 100. Save an audit reason.', body: [
                'rating_weight' => self::field('number', 'Rating weight percentage.', 40),
                'distance_weight' => self::field('number', 'Distance weight percentage.', 30),
                'completed_jobs_weight' => self::field('number', 'Completed-jobs weight percentage.', 20),
                'experience_weight' => self::field('number', 'Experience weight percentage.', 10), 'reason' => $reason,
            ], response: ['message' => 'Ranking settings saved.']),
            'AdminVerificationController@index' => self::endpoint('List Worker applications', 'Admin', 'List Worker verification applications, ten per page, including document counts.', response: ['worker_id' => 1, 'full_name' => 'Example Worker', 'email' => 'worker@example.test', 'verification_status' => 'Pending', 'account_status' => 'active', 'document_count' => 1], query: $search + ['status' => self::field('string', 'Pending, Verified, Rejected, or Needs Review.', 'Pending', false)], perPage: 10),
            'AdminVerificationController@show' => self::endpoint('Read a Worker application and its documents', 'Admin', 'Return the current profile, account, skills, private document metadata, readiness and review_version for a combined verification decision.', response: ['worker' => $worker, 'user' => $user, 'skills' => [$category], 'documents' => [$document + ['file_available' => true]], 'is_complete' => true, 'review_version' => str_repeat('0', 64)]),
            'AdminVerificationController@review' => self::endpoint('Review a Worker and all documents together', 'Admin', 'Apply one decision to the profile and submitted documents. Approval requires a complete profile, active account, Government ID and readable files. A stale review_version returns 409.', body: $identityDecision + ['review_version' => self::field('string', '64-character version returned by the latest application read.', str_repeat('0', 64))], response: ['message' => 'Worker profile and documents reviewed successfully.']),
            'OperationsController@verifyWorker' => self::endpoint('Review Worker profile verification', 'Admin', 'Profile-only verification action. Approval requires a complete profile and an already approved Government ID. The combined application review also handles the documents.', body: $identityDecision, response: ['message' => 'Worker verification updated']),
            'OperationsController@auditLogs' => self::endpoint('Read Admin audit logs', 'Admin', 'List recorded administrative actions, newest first.', response: ['log_id' => 1, 'admin_id' => 3, 'administrator' => 'Example Admin', 'action_type' => 'worker_verification', 'target_type' => 'worker_profile', 'target_id' => 1, 'description' => 'Verified after document review.', 'created_at' => '2026-11-01T01:00:00Z'], perPage: 10),
            'AccountPaymentController@adminDocuments' => self::endpoint('Read verification document metadata', 'Admin', 'List private document metadata. File downloads require a separately authorized download request.', response: $document + ['worker_id' => 1, 'worker_name' => 'Example Worker'], perPage: 20),
            'PortalController@adminRecords' => self::endpoint('Read Admin network records', 'Admin', 'The type path parameter selects clients, categories, payments, reports, or jobs. Each selection returns its corresponding paginated records.', response: $job, perPage: 10),
            'AccountPaymentController@clientPayments' => self::endpoint('Read Client payment history', 'Client', 'List payment records for the current Client’s bookings.', response: $payment, query: $perPage, perPage: 20),
            'AccountPaymentController@workerPayments' => self::endpoint('Read Worker earnings', 'Worker', 'List Client payment records separately from Worker payout status.', response: $payment + ['payout_id' => 1, 'payout_status' => 'Requested', 'payout_received_at' => null], query: $perPage, perPage: 20),
            'AccountPaymentController@payableRequests' => self::endpoint('List completed bookings for checkout', 'Client', 'Return completed owned bookings and current payment information. Checkout is enabled after the agreed work is completed.', response: $job + ['payment_status' => 'Pending', 'payment_provider' => null], perPage: 10),
            'AccountPaymentController@payableRequest' => self::endpoint('Read a completed booking for payment', 'Client', 'Read an owned completed booking with an accepted or legacy quote. Used after scanning its payment QR.', response: ['request' => array_replace($job, ['status' => 'Completed', 'quote_status' => 'Accepted', 'payment_status' => 'Pending'])]),
            'AccountPaymentController@paymentQr' => self::endpoint('Get a booking payment QR payload', 'Worker', 'Only the assigned Worker can request the QR payload for a completed agreed booking. Already paid/refunded or historical incompatible payments return 409. The QR identifies the booking for Client checkout.', response: ['request_id' => 1, 'amount' => '500.00', 'currency' => 'PHP', 'client_name' => 'Example Client', 'value' => 'hanaply://payments?requestId=1&v=1']),
            'XenditController@checkout' => self::endpoint('Create or resume Xendit test checkout', 'Client', 'Create or resume hosted checkout for an owned completed booking with an agreed amount. The server determines the amount. Browser return URLs do not establish Paid status.', response: ['checkout_url' => 'https://example.test/hosted-test-checkout']),
            'XenditController@refreshPayment' => self::endpoint('Verify payment status with Xendit', 'Client', 'Reconcile an owned booking against provider details. Paid is recorded only after verified transaction details. This operation may contact Xendit in test mode.', response: ['payment_status' => 'Paid', 'message' => 'Payment confirmed.']),
            'XenditController@webhook' => self::endpoint('Receive verified Xendit test events', 'Xendit callback token', 'Provider callback for payment sessions, payments and v3 payouts. Requires x-callback-token matching the private server setting and test-mode configuration. Live events return 400. Payload details are verified before payment or payout state changes.', body: [
                'event' => self::field('string', 'Xendit event name, such as a payment-session event or v3_payout.*.', 'v3_payout.succeeded'),
                'data' => self::field('object', 'Provider payload including real event identifiers, reference, amount and currency. The illustration is incomplete for reconciliation; use an actual sandbox event.', ['payout_id' => 'po-11111111-1111-4111-8111-111111111111', 'status' => 'SUCCEEDED', 'reference_id' => 'example-reference', 'destination_amount' => 50000, 'destination_currency' => 'PHP']),
                'livemode' => self::field('boolean', 'Must be false when supplied.', false, false),
            ], response: ['ok' => true]),
            'WorkerPayoutController@account' => self::endpoint('Read the Worker receiving account', 'Worker', 'Return the current Worker’s GCash receiving account and review state, or null.', response: ['account' => $account]),
            'WorkerPayoutController@saveAccount' => self::endpoint('Save a GCash receiving account', 'Worker', 'Verify the account password and save the Worker’s receiving details for Admin review. Revision 0 creates an account; later edits require the current revision. Conflicting revisions or in-flight transfers can return 409.', body: [
                'current_password' => $password,
                'account_name' => self::field('string', 'Registered full name with at least two name parts, up to 150 characters.', 'Example Worker'),
                'account_number' => self::field('string', 'Philippine mobile number in 09XXXXXXXXX, +639XXXXXXXXX or 639XXXXXXXXX format.', '09123456789'),
                'street_line_1' => self::field('string', 'Street or barangay, up to 255 characters.', 'Example Street'),
                'city' => self::field('string', 'City/municipality, up to 100 characters.', 'Bongabong'),
                'revision' => self::field('integer', '0 for a new account, otherwise the current revision.', 0),
            ], response: ['message' => 'GCash receiving account saved for Admin review.', 'account' => $account]),
            'WorkerPayoutController@accounts' => self::endpoint('List GCash receiving accounts for review', 'Admin', 'List Worker receiving accounts with masked mobile numbers.', response: $account + ['worker_name' => 'Example Worker'], query: ['status' => self::field('string', 'Optional Pending, Verified, or Rejected filter.', 'Pending', false)], perPage: 10),
            'WorkerPayoutController@showAccount' => self::endpoint('Read a receiving account for Admin review', 'Admin', 'Return current receiving details and the Worker profile’s verification state.', response: ['account' => $account + ['account_number' => '09123456789'], 'worker_name' => 'Example Worker', 'profile_verification' => 'Verified']),
            'WorkerPayoutController@reviewAccount' => self::endpoint('Review a GCash receiving account', 'Admin', 'Verify the latest receiving account revision and record approval or rejection. This records the Admin decision. Payout receipt is verified separately with Xendit.', body: [
                'revision' => self::field('integer', 'Latest receiving account revision, at least 1.', 1),
                'decision' => self::field('string', 'Verified or Rejected.', 'Verified'), 'reason' => $reason,
            ], response: ['message' => 'Receiving account review saved.']),
            'WorkerPayoutController@index' => self::endpoint('List payout requests and readiness', 'Worker or Admin', 'Workers see their own payout requests. The Admin URL lists network payouts. Return values distinguish Client payment state, payout state and sending configuration.', response: ['payouts' => $payout, 'configuration' => ['ready' => false]], perPage: 10),
            'WorkerPayoutController@requestPayout' => self::endpoint('Request a Worker payout', 'Worker', 'Request an eligible, confirmed Xendit payment for Admin review. Requires the Worker’s verified receiving account. Live payouts are disabled.', body: ['expected_account_revision' => self::field('integer', 'Optional reviewed account revision, at least 1.', 1, false)], response: ['message' => 'Payout requested for Admin review and Xendit sandbox sending.', 'payout_id' => 1, 'status' => 'Requested']),
            'WorkerPayoutController@send' => self::endpoint('Send a reviewed sandbox payout', 'Admin', 'Verify the Admin password and submit the payout to Xendit test mode. Transfer receipt is reconciled using provider details and callbacks.', body: ['current_password' => $password, 'reason' => $reason], response: ['message' => 'Sandbox payout status: Processing. No real funds moved.', 'status' => 'Processing']),
            'WorkerPayoutController@refresh' => self::endpoint('Reconcile a payout with Xendit', 'Worker owner or Admin', 'Verify the current transfer status using provider details. Only Admins may provide a recovery transfer_id. Workers can check their own payout.', body: ['transfer_id' => self::field('string', 'Optional Admin-only recovery payout ID in po-UUID format.', 'po-11111111-1111-4111-8111-111111111111', false)], response: ['message' => 'Provider-verified payout status: Succeeded', 'status' => 'Succeeded']),
            'WorkerPayoutController@cancel' => self::endpoint('Cancel an unsent payout request', 'Admin', 'Only Requested or provider-rejected Failed payouts can be cancelled.', body: ['reason' => $reason], response: ['message' => 'Unsent payout request cancelled. The Client payment is unchanged.']),
            'MobilePushController@configuration' => self::endpoint('Read Android push readiness', 'Client or Worker', 'Return Expo push registration readiness and the expected project UUID.', response: ['ready' => false, 'project_id' => '11111111-1111-4111-8111-111111111111']),
            'MobilePushController@inspect' => self::endpoint('Inspect a device push binding', 'Client or Worker', 'Prove installation ownership and read the current binding ID, or null.', body: $device, response: ['binding_id' => null]),
            'MobilePushController@store' => self::endpoint('Register an Android push device', 'Client or Worker', 'Bind an Expo token to the signed-in account using installation proof and an expected binding. Conflicting device ownership returns 409.', body: $device + [
                'expected_binding_id' => self::field('string', 'Required key containing the current binding UUID, or null for first registration.', null),
                'registration_id' => self::field('string', 'New registration UUID, different from the expected binding.', '22222222-2222-4222-8222-222222222222'),
                'force_new_binding' => self::field('boolean', 'Optional explicit account/device rebinding request.', false, false),
                'project_id' => self::field('string', 'Expo project UUID matching the server configuration.', '11111111-1111-4111-8111-111111111111'),
                'expo_push_token' => self::field('string', 'Valid ExpoPushToken[...] or ExponentPushToken[...], maximum 255 characters.', 'ExpoPushToken[EXAMPLE_DEVICE_TOKEN]'),
            ], response: ['binding_id' => '22222222-2222-4222-8222-222222222222', 'enabled' => true]),
            'MobilePushController@disable' => self::endpoint('Disable a device push binding', 'Installation proof', 'Disable one or two known bindings using installation_id and installation_secret. This supports logout cleanup when the JWT is unavailable.', body: $device + ['binding_ids' => self::field('string[]', 'One or two distinct binding UUIDs.', ['22222222-2222-4222-8222-222222222222'])], response: ['message' => 'Device notifications disabled.']),
        ];
    }
}
